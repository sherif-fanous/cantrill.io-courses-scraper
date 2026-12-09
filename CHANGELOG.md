# Changelog

## 2.10.0 2026-12-08

- **Bug Fix** Make the chart's shared content match the study guide (#4)
- **Bug Fix** Download the study guide once per click (#4)
- **Chore** Replace jsdom with node-html-parser
- **Chore** Configure Renovate, automerging minor and patch updates
- **Docs** Replace the architecture diagram

## 2.9.0 2026-12-08

- **Feature** Smarter fuzzy matching: compare titles without tags, punctuation
  and generic words (AWS, Amazon, Architecture, 101, Refresher...), and accept a
  lower score when durations are identical
- **Feature** Match list entries by title, with an optional duration for
  lectures that share a title
- **Feature** Add `npm run review-matches` to compare matching changes against
  the live site
- **Bug Fix** Update the Security Specialty exam code to SCS-C02
- **Chore** Replace the stale forced, invalid and skipped match entries
- **Chore** Drop the unused `s3:GetObject` permission from the Lambda IAM policy

## 2.8.0 2026-12-08

- **Feature** Email the error when a scheduled run fails
- **Bug Fix** Fail the run instead of publishing 0 lectures when a course page
  has no curriculum
- **Bug Fix** Cache the generated site files for 5 minutes so updates appear
  promptly
- **Bug Fix** Keep lectures with duplicate titles when matching shared content
- **Bug Fix** Parse h:mm:ss lecture durations
- **Bug Fix** Only enable debug output when DEBUG is "true"
- **Chore** Deploy with SAM and remove the converted CloudFormation template
- **Chore** Bundle config files and templates with the Lambda instead of reading
  them from S3
- **Chore** Remove the unused chart module and the node-fetch and
  signature-v4-crt dependencies
- **Chore** Upgrade eta, AWS SDK, jsdom, ESLint and Prettier, and move to
  Node.js 24

## 2.7.0 2026-12-08

- **Bug Fix** Support Teachable's new `curriculum_v2` sales page layout
  (associate courses were showing 0 lectures)
- **Chore** Update associate courses: DVA-C03, new SAA-C03 URL, SysOps renamed
  to CloudOps Engineer (SOA-C03)
- **Chore** Upgrade Lambda runtime from nodejs14.x to nodejs22.x
- **Chore** Add `deploy.sh` and deployment docs

## 2.6.1 2023-02-26

- **Feature** Expose generated courses.json into the S3 bucket
- **Chore** Update config_files/courses.json

## 2.6.0 2022-01-17

- Code cleanup and refactoring

## 2.5.0 2022-01-17

- **Feature** Added Study Guide functionality
- Code cleanup and refactoring

## 2.4.0 2022-01-09

- Replaced flexsearch with fuzzyset.js
- **Feature** Added "FUZZY_SET_MINIMUM_SCORE_MATCH" environment variable to
  specify the minimum score required when trying to match lectures
- **Feature** Added "FUZZY_SET_INVALID_MATCHES" environment variable to override
  some invalid lecture matches
- **Feature** Added "LECTURES_SKIP_LIST" environment variable to specify
  lectures that should not be matched
- **Feature** Updated the tooltip text of the mini icons to include the name of
  the matched lecture

## 2.3.0 2021-11-07

- **Bug Fix** Improved logic used to determine shared lectures
- **Feature** Added AWS Certified DevOps Engineer course

## 2.2.0 2021-10-03

- **Bug Fix** Added lecture duration comparison even in case the lecture titles
  are identical
- **Bug Fix** Improved logic used to generate the intersection in the chart
- **Feature** Added "DURATION_VARIANCE_PERCENTAGE" environment variable to
  easily configure the allowed duration variance when trying to match lectures

## 2.1.0 2021-08-25

- **Feature** Add more details to the tooltip description of the intersection
  area

## 2.0.0 2021-08-24

- **Feature** UI/UX redesign
- **Feature** Added mini icons next to lectures to signify that the lecture is
  shared with other courses
- **Feature** Added charts functionality
- Code cleanup and refactoring

## 1.1.1 2021-08-11

- Improved HTML layout

## 1.1.0 2021-08-11

- **Feature** Added lectures count to courses and sections
- Code cleanup and refactoring

## 1.0.0

- Initial release
