const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const LIVE_URL = 'https://cantrill.io.i-aws.cloud/courses.json';
const OUTPUT = path.join(ROOT, 'output', 'match-review.md');
const POSSIBLE_MISS_MINIMUM_SCORE = 0.5;

const template = fs.readFileSync(path.join(ROOT, '..', 'template.yaml'), 'utf8');

for (const name of [
  'DURATION_VARIANCE_PERCENTAGE',
  'FUZZY_SET_MINIMUM_SCORE_MATCH',
  'FUZZY_SET_SAME_DURATION_MINIMUM_SCORE_MATCH'
]) {
  process.env[name] ??= template.match(new RegExp(`${name}: ([\\d.]+)`))[1];
}

const FuzzySet = require('fuzzyset');

const { analyzeCourses, nameLectures, toListKeys } = require('../lib/analytics');

const VARIANCE = Number.parseFloat(process.env.DURATION_VARIANCE_PERCENTAGE);

const flatten = (courses) => Object.values(courses).flat();

const durationDelta = (lecture, otherLecture) =>
  lecture.isVideo && otherLecture.isVideo
    ? (Math.abs(lecture.duration - otherLecture.duration) / Math.min(lecture.duration, otherLecture.duration)) * 100
    : 0;

const cell = (text) => String(text).replace(/\|/g, '\\|');

const table = (headers, rows) => [
  `| ${headers.join(' | ')} |`,
  `| ${headers.map(() => '---').join(' | ')} |`,
  ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`)
];

const groupByTitles = (items) => {
  const groups = new Map();

  for (const item of items) {
    const key = `${item.lecture.titleWithDuration}\u0000${item.otherLecture.titleWithDuration}`;

    if (!groups.has(key)) {
      groups.set(key, { ...item, pairs: [] });
    }

    groups.get(key).pairs.push(`${item.course}→${item.otherCourse}`);
  }

  return [...groups.values()];
};

const linksOf = (courses) => {
  const links = new Map();
  const flattenedCourses = flatten(courses);

  flattenedCourses.forEach((course, i) => {
    for (const otherCourse of flattenedCourses.slice(i + 1)) {
      for (const lecture of Object.values(course.lectures)) {
        const otherTitle = lecture.sharedWith[otherCourse.code];

        if (otherTitle) {
          links.set(`${course.code}\u0000${lecture.titleWithDuration}\u0000${otherCourse.code}\u0000${otherTitle}`, {
            course: course.code,
            lecture,
            otherCourse: otherCourse.code,
            otherLecture: Object.values(otherCourse.lectures).find((l) => l.titleWithDuration === otherTitle)
          });
        }
      }
    }
  });

  return links;
};

const findPossibleMisses = (courses) => {
  const flattenedCourses = flatten(courses);
  const named = flattenedCourses.map(nameLectures);
  const misses = [];

  flattenedCourses.forEach((course, i) => {
    flattenedCourses.slice(i + 1).forEach((otherCourse, offset) => {
      const otherLectures = named[i + 1 + offset];
      const fuzzyset = FuzzySet([...otherLectures.keys()], false);

      for (const [name, lecture] of named[i]) {
        if (
          lecture.sharedWith[otherCourse.code] ||
          lecture.isPracticeExam ||
          lecture.isQuestionTechnique ||
          lecture.isQuiz
        ) {
          continue;
        }

        const [best] = (fuzzyset.get(name, null, POSSIBLE_MISS_MINIMUM_SCORE) || []).filter(
          ([, otherName]) => !otherLectures.get(otherName).sharedWith[course.code]
        );

        if (best) {
          const otherLecture = otherLectures.get(best[1]);

          if (lecture.isVideo && otherLecture.isVideo && durationDelta(lecture, otherLecture) <= VARIANCE) {
            misses.push({ course: course.code, lecture, otherCourse: otherCourse.code, otherLecture, score: best[0] });
          }
        }
      }
    });
  });

  return misses;
};

const findUnusedListEntries = (courses) => {
  const lectureKeys = new Set(
    flatten(courses).flatMap((course) =>
      Object.values(course.lectures).flatMap((lecture) => toListKeys(lecture.titleWithDuration))
    )
  );
  const unused = [];

  for (const fileName of ['forced_matches.json', 'fuzzyset_invalid_matches.json', 'skipped_matches.json']) {
    const entries = JSON.parse(fs.readFileSync(path.join(ROOT, 'config_files', fileName), 'utf8'));
    const titles = Array.isArray(entries) ? entries : Object.entries(entries).flat(2);

    for (const title of titles) {
      if (!lectureKeys.has(toListKeys(title).at(-1))) {
        unused.push([fileName, title]);
      }
    }
  }

  return unused;
};

const main = async () => {
  const live = await (await fetch(LIVE_URL)).json();
  const courses = structuredClone(live);

  for (const course of flatten(courses)) {
    for (const lecture of Object.values(course.lectures)) {
      lecture.sharedWith = {};
    }
  }

  const matches = analyzeCourses(courses);
  const liveLinks = linksOf(live);
  const newLinks = linksOf(courses);
  const gained = groupByTitles([...newLinks].filter(([key]) => !liveLinks.has(key)).map(([, link]) => link));
  const lost = groupByTitles([...liveLinks].filter(([key]) => !newLinks.has(key)).map(([, link]) => link));
  const scored = groupByTitles(matches.filter((match) => match.score !== null && match.method !== 'exact')).sort(
    (a, b) => a.score - b.score
  );
  const possibleMisses = groupByTitles(findPossibleMisses(courses)).sort((a, b) => b.score - a.score);
  const unused = findUnusedListEntries(courses);
  const counts = {};

  for (const match of matches) {
    counts[match.method] = (counts[match.method] || 0) + 1;
  }

  const linkRows = (links) =>
    links.map((link) => [
      link.pairs.join(', '),
      link.lecture.titleWithDuration,
      link.otherLecture?.titleWithDuration ?? '?'
    ]);

  const lines = [
    '# Match review',
    '',
    `Matches by method: ${Object.entries(counts)
      .map(([method, count]) => `${method} ${count}`)
      .join(', ')} (total ${matches.length}).`,
    '',
    `## Changes compared with the live site: ${gained.length} gained, ${lost.length} lost`,
    '',
    '### Gained',
    '',
    ...table(['Courses', 'Lecture', 'Matched with'], linkRows(gained)),
    '',
    '### Lost',
    '',
    ...table(['Courses', 'Lecture', 'Was matched with'], linkRows(lost)),
    '',
    `## Fuzzy and same-duration matches, lowest score first (${scored.length})`,
    '',
    ...table(
      ['Score', 'Method', 'Δ duration', 'Courses', 'Lecture', 'Matched with'],
      scored.map((match) => [
        `${(match.score * 100).toFixed(0)}%`,
        match.method,
        `${durationDelta(match.lecture, match.otherLecture).toFixed(1)}%`,
        match.pairs.join(', '),
        match.lecture.titleWithDuration,
        match.otherLecture.titleWithDuration
      ])
    ),
    '',
    `## Possible misses: unmatched, similar title, duration within ${VARIANCE}% (${possibleMisses.length})`,
    '',
    ...table(
      ['Score', 'Δ duration', 'Courses', 'Lecture', 'Best candidate'],
      possibleMisses.map((miss) => [
        `${(miss.score * 100).toFixed(0)}%`,
        `${durationDelta(miss.lecture, miss.otherLecture).toFixed(1)}%`,
        miss.pairs.join(', '),
        miss.lecture.titleWithDuration,
        miss.otherLecture.titleWithDuration
      ])
    ),
    '',
    `## List entries that match no lecture (${unused.length})`,
    '',
    ...table(['File', 'Entry'], unused)
  ];

  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, `${lines.join('\n')}\n`);

  console.log(
    `${matches.length} matches; ${gained.length} gained and ${lost.length} lost vs live; ${possibleMisses.length} possible misses; ${unused.length} unused list entries`
  );
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT)}`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
