const FuzzySet = require('fuzzyset');

const { readFile } = require('./files');

const DURATION_VARIANCE_PERCENTAGE = Number.parseFloat(process.env.DURATION_VARIANCE_PERCENTAGE);
const FUZZY_SET_MINIMUM_SCORE_MATCH = Number.parseFloat(process.env.FUZZY_SET_MINIMUM_SCORE_MATCH);
const FUZZY_SET_SAME_DURATION_MINIMUM_SCORE_MATCH = Number.parseFloat(
  process.env.FUZZY_SET_SAME_DURATION_MINIMUM_SCORE_MATCH
);
const GENERIC_WORDS = ['aws', 'amazon', 'architecture', '101', 'refresher', 'overview', 'deep dive', 'the'];
const DURATION_PATTERN = /\(((?:\d+:)?\d+:\d+)\)\s*$/;

const toComparableTitle = (title) => {
  const cleanTitle = title
    .replace(/\[.*?\]/g, ' ')
    .replace(DURATION_PATTERN, ' ')
    .toLowerCase();
  let comparableTitle = cleanTitle.replace(/&/g, ' and ').replace(/[^a-z0-9@]+/g, ' ');

  for (const word of GENERIC_WORDS) {
    comparableTitle = comparableTitle.replace(new RegExp(`\\b${word}\\b`, 'g'), ' ');
  }

  comparableTitle = comparableTitle.replace(/\s+/g, ' ').trim();

  return comparableTitle.length >= 3 ? comparableTitle : cleanTitle.replace(/\s+/g, ' ').trim();
};

const toListKeys = (title) => {
  const comparableTitle = toComparableTitle(title);
  const duration = title.match(DURATION_PATTERN)?.[1];

  return duration ? [comparableTitle, `${comparableTitle} (${duration})`] : [comparableTitle];
};

const toListEntryKey = (title) => toListKeys(title).at(-1);

const nameLectures = (course) => {
  const lecturesByName = new Map();

  for (const lecture of Object.values(course.lectures)) {
    const baseName = `${lecture.isTheory ? '[theory]' : '[demo]'}: ${toComparableTitle(lecture.titleWithDuration)}`;
    let name = baseName;

    for (let i = 2; lecturesByName.has(name); i++) {
      name = `${baseName} #${i}`;
    }

    lecturesByName.set(name, lecture);
  }

  return lecturesByName;
};

const isListed = (pairs, lecture, otherLecture) => {
  const otherKeys = toListKeys(otherLecture.titleWithDuration);

  return toListKeys(lecture.titleWithDuration).some((key) =>
    otherKeys.some((otherKey) => pairs.get(key)?.has(otherKey))
  );
};

const durationsMatch = (lecture, otherLecture) => {
  if (lecture.isVideo !== otherLecture.isVideo) {
    return false;
  }

  if (!lecture.isVideo) {
    return true;
  }

  const durationDeltaPercentage = (
    (Math.abs(lecture.duration - otherLecture.duration) / Math.min(lecture.duration, otherLecture.duration)) *
    100
  ).toFixed(2);

  return durationDeltaPercentage <= DURATION_VARIANCE_PERCENTAGE;
};

const findFuzzyMatch = (fuzzyset, otherLectures, name, lecture, configuration) => {
  for (const [score, otherName] of fuzzyset.get(name, null, FUZZY_SET_MINIMUM_SCORE_MATCH) || []) {
    const otherLecture = otherLectures.get(otherName);

    if (!isListed(configuration.invalidMatches, lecture, otherLecture)) {
      return { otherLecture, method: 'fuzzy', score };
    }
  }

  for (const [score, otherName] of fuzzyset.get(name, null, FUZZY_SET_SAME_DURATION_MINIMUM_SCORE_MATCH) || []) {
    const otherLecture = otherLectures.get(otherName);

    if (
      lecture.isVideo &&
      otherLecture.isVideo &&
      lecture.duration === otherLecture.duration &&
      !isListed(configuration.invalidMatches, lecture, otherLecture)
    ) {
      return { otherLecture, method: 'same duration', score };
    }
  }

  return null;
};

const findForcedMatch = (otherLectures, lecture, configuration) => {
  for (const otherLecture of otherLectures.values()) {
    if (isListed(configuration.forcedMatches, lecture, otherLecture)) {
      return { otherLecture, method: 'forced', score: null };
    }
  }

  return null;
};

const analyzeCourseSharedContent = (course, lectures, otherCourse, otherLectures, configuration, matches) => {
  const fuzzyset = FuzzySet([...otherLectures.keys()], false);

  for (const [name, lecture] of lectures) {
    if (
      toListKeys(lecture.titleWithDuration).some((key) => configuration.skippedMatches.has(key)) ||
      lecture.isPracticeExam ||
      lecture.isQuestionTechnique ||
      lecture.isQuiz
    ) {
      continue;
    }

    let match = otherLectures.has(name)
      ? { otherLecture: otherLectures.get(name), method: 'exact', score: 1 }
      : findFuzzyMatch(fuzzyset, otherLectures, name, lecture, configuration);

    if (match === null || !durationsMatch(lecture, match.otherLecture)) {
      match = findForcedMatch(otherLectures, lecture, configuration);
    }

    if (match !== null) {
      lecture.sharedWith[otherCourse.code] = match.otherLecture.titleWithDuration;
      match.otherLecture.sharedWith[course.code] = lecture.titleWithDuration;

      matches.push({
        course: course.code,
        lecture,
        otherCourse: otherCourse.code,
        otherLecture: match.otherLecture,
        method: match.method,
        score: match.score
      });
    }
  }
};

const loadPairs = (fileName) => {
  const pairs = new Map();
  const addPair = (title, otherTitle) => {
    const key = toListEntryKey(title);

    if (!pairs.has(key)) {
      pairs.set(key, new Set());
    }

    pairs.get(key).add(toListEntryKey(otherTitle));
  };

  for (const [title, otherTitles] of Object.entries(JSON.parse(readFile(fileName)))) {
    for (const otherTitle of otherTitles) {
      addPair(title, otherTitle);
      addPair(otherTitle, title);
    }
  }

  return pairs;
};

const loadConfiguration = () => ({
  forcedMatches: loadPairs('config_files/forced_matches.json'),
  invalidMatches: loadPairs('config_files/fuzzyset_invalid_matches.json'),
  skippedMatches: new Set(JSON.parse(readFile('config_files/skipped_matches.json')).map(toListEntryKey))
});

exports.analyzeCourses = (courses) => {
  const configuration = loadConfiguration();
  const flattenedCourses = Object.values(courses).flat();
  const lecturesByCourse = flattenedCourses.map(nameLectures);
  const matches = [];

  for (let i = 0; i < flattenedCourses.length; i++) {
    for (let j = i + 1; j < flattenedCourses.length; j++) {
      analyzeCourseSharedContent(
        flattenedCourses[i],
        lecturesByCourse[i],
        flattenedCourses[j],
        lecturesByCourse[j],
        configuration,
        matches
      );
    }
  }

  return matches;
};

exports.nameLectures = nameLectures;
exports.toListKeys = toListKeys;
