const { parse } = require('node-html-parser');

const { secondsToHHMMSS } = require('./helpers/time-format.js');

const extractLectureTitleWithDuration = (sectionItemLi) => {
  const lectureName = sectionItemLi.querySelector('.block__curriculum__section__list__item__lecture-name');

  if (lectureName) {
    const lectureDuration = sectionItemLi.querySelector('.block__curriculum__section__list__item__lecture-duration');

    return [lectureName.textContent, lectureDuration ? lectureDuration.textContent : '']
      .map((token) => token.replace(/\s+/g, ' ').trim())
      .filter((token) => token)
      .join(' ')
      .replace(/\[email\s+protected\]*/, 'Lambda@Edge');
  }

  const sectionItemTextContent = sectionItemLi.textContent.trim();
  const nonEmptyTokens = [];

  for (const sectionItemTextContentToken of sectionItemTextContent.split('\n')) {
    const trimmedSectionItemTextContentToken = sectionItemTextContentToken.trim();

    if (trimmedSectionItemTextContentToken) {
      nonEmptyTokens.push(trimmedSectionItemTextContentToken);
    }
  }

  /*
   * Cloudflare obfuscates Lamba@Edge. Manually replace the obfuscation.
   */
  return nonEmptyTokens
    .slice(1)
    .join(' ')
    .replace(/\[email\s+protected\]*/, 'Lambda@Edge');
};

const extractSectionTitle = (sectionTitleTextContent) => {
  for (const sectionTitleTextContentToken of sectionTitleTextContent.split('\n')) {
    const trimmedSectionTitleTextContentToken = sectionTitleTextContentToken.trim();

    if (trimmedSectionTitleTextContentToken) {
      return trimmedSectionTitleTextContentToken;
    }
  }
};

exports.scrapeCourse = async (course) => {
  let courseTheoryCount = 0;
  let courseDemoCount = 0;
  let courseTheoryDurationSeconds = 0;
  let courseDemoDurationSeconds = 0;

  const courseSections = [];
  const courseLectures = {};

  const response = await fetch(course.url);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${course.code} at ${course.url}`);
  }

  const document = parse(await response.text());
  const sectionDivs = document.querySelectorAll('.course-section, .block__curriculum__section');

  if (sectionDivs.length === 0) {
    throw new Error(`No curriculum found for ${course.code} at ${course.url} (landed on ${response.url})`);
  }

  sectionDivs.forEach((sectionDiv) => {
    let sectionTheoryCount = 0;
    let sectionDemoCount = 0;
    let sectionTheoryDurationSeconds = 0;
    let sectionDemoDurationSeconds = 0;

    const sectionLectures = [];
    const sectionTitle = extractSectionTitle(
      sectionDiv.querySelector('.section-title, .block__curriculum__section__title').textContent.trim()
    );
    const sectionItemLis = sectionDiv.querySelectorAll('.section-item, .block__curriculum__section__list__item');

    sectionItemLis.forEach((sectionItemLi) => {
      let isVideoLecture = true;
      let isPracticeExamLecture = false;
      let isQuestionTechniqueLecture = false;
      let isQuizLecture = false;
      let isTheoryLecture = true;
      let lectureDurationSeconds = 0;

      const lectureTitleWithDuration = extractLectureTitleWithDuration(sectionItemLi);
      const durationMatch = lectureTitleWithDuration.match(/\((?:(\d+):)?(\d+):(\d+)\)$/);

      if (durationMatch !== null) {
        lectureDurationSeconds =
          parseInt(durationMatch[1] || 0) * 3600 + parseInt(durationMatch[2]) * 60 + parseInt(durationMatch[3]);

        if (lectureTitleWithDuration.search(/demo/iu) !== -1) {
          courseDemoCount++;
          sectionDemoCount++;

          courseDemoDurationSeconds += lectureDurationSeconds;
          sectionDemoDurationSeconds += lectureDurationSeconds;

          isTheoryLecture = false;
        } else {
          if (
            lectureTitleWithDuration.search(/exam question/iu) !== -1 ||
            lectureTitleWithDuration.search(/exam technique/iu) !== -1 ||
            lectureTitleWithDuration.search(/question technique/iu) !== -1
          ) {
            isQuestionTechniqueLecture = true;
          }

          courseTheoryCount++;
          sectionTheoryCount++;

          courseTheoryDurationSeconds += lectureDurationSeconds;
          sectionTheoryDurationSeconds += lectureDurationSeconds;
        }
      } else {
        courseTheoryCount++;
        sectionTheoryCount++;

        isVideoLecture = false;

        if (lectureTitleWithDuration.search(/practice exam/iu) !== -1) {
          isPracticeExamLecture = true;
        } else if (lectureTitleWithDuration.search(/quiz/iu) !== -1) {
          isQuizLecture = true;
        }
      }

      const lecture = {
        titleWithDuration: lectureTitleWithDuration,
        duration: lectureDurationSeconds,
        isVideo: isVideoLecture,
        isTheory: isTheoryLecture,
        isPracticeExam: isPracticeExamLecture,
        isQuestionTechnique: isQuestionTechniqueLecture,
        isQuiz: isQuizLecture,
        sharedWith: {},
        tags: Array.from(lectureTitleWithDuration.matchAll(/(\[.*?\])/g))
          .map((match) => {
            return match[0];
          })
          .sort()
      };

      sectionLectures.push(lecture);

      const lectureKey = `${isTheoryLecture ? '[theory]' : '[demo]'}: ${lecture.titleWithDuration
        .replace(/\[.*?\]/gi, '')
        .replace(/\s+/gi, ' ')
        .replace(/^\s+-/, '')
        .replace(/\((?:\d+:)?\d+:\d+\)$/, '')
        .toLowerCase()
        .trim()}`;
      let uniqueLectureKey = lectureKey;

      for (let i = 2; uniqueLectureKey in courseLectures; i++) {
        uniqueLectureKey = `${lectureKey} #${i}`;
      }

      courseLectures[uniqueLectureKey] = lecture;
    });

    courseSections.push({
      title: sectionTitle,
      count: {
        total: sectionTheoryCount + sectionDemoCount,
        theory: sectionTheoryCount,
        demo: sectionDemoCount
      },
      duration: {
        total: {
          seconds: sectionTheoryDurationSeconds + sectionDemoDurationSeconds,
          hhmmss: secondsToHHMMSS(sectionTheoryDurationSeconds + sectionDemoDurationSeconds)
        },
        theory: { seconds: sectionTheoryDurationSeconds, hhmmss: secondsToHHMMSS(sectionTheoryDurationSeconds) },
        demo: { seconds: sectionDemoDurationSeconds, hhmmss: secondsToHHMMSS(sectionDemoDurationSeconds) },
        sharedWith: {}
      },
      lectures: sectionLectures
    });
  });

  Object.assign(course, {
    count: {
      total: courseTheoryCount + courseDemoCount,
      theory: courseTheoryCount,
      demo: courseDemoCount
    },
    duration: {
      total: {
        seconds: courseTheoryDurationSeconds + courseDemoDurationSeconds,
        hhmmss: secondsToHHMMSS(courseTheoryDurationSeconds + courseDemoDurationSeconds)
      },
      theory: { seconds: courseTheoryDurationSeconds, hhmmss: secondsToHHMMSS(courseTheoryDurationSeconds) },
      demo: { seconds: courseDemoDurationSeconds, hhmmss: secondsToHHMMSS(courseDemoDurationSeconds) },
      sharedWith: {}
    },
    lectures: courseLectures,
    sections: courseSections
  });
};
