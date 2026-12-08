const fs = require('fs');
const util = require('util');
const zlib = require('zlib');

const { Eta } = require('eta');

const { analyzeCourses } = require('./lib/analytics');
const { readFile } = require('./lib/files');
const { putS3Object } = require('./lib/s3');
const { scrapeCourse } = require('./lib/scraper');

const { version } = require('./package.json');

const DEBUG = process.env.DEBUG === 'true';

const eta = new Eta({ autoTrim: false });

const processCourses = async (courses) => {
  console.log('Scraping courses');

  await Promise.all(Object.values(courses).flat().map(scrapeCourse));

  console.log('Scraped courses');

  console.log('Analyzing courses');

  await analyzeCourses(courses);

  console.log('Analyzed courses');
};

const putS3Objects = async (templates) => {
  console.log('Uploading templates to S3');

  for (const templateKey of Object.keys(templates)) {
    const template = templates[templateKey];

    await putS3Object(
      template.objectKey,
      template.gzippedRenderedTemplate,
      template.contentType,
      template.contentEncoding
    );
  }

  console.log('Uploaded templates to S3');
};

const renderGzipTemplates = async (templates, templateData) => {
  console.log('Rendering templates');

  for (const templateKey of Object.keys(templates)) {
    const template = templates[templateKey];

    template.renderedTemplate = eta.renderString(readFile(template.etaTemplate), templateData);
    template.gzippedRenderedTemplate = await util.promisify(zlib.gzip)(template.renderedTemplate);

    if (DEBUG) {
      fs.writeFileSync(`output/s3/${template.objectKey}`, template.renderedTemplate);
    }
  }

  console.log('Rendered templates');
};

exports.lambdaHandler = async () => {
  const templateData = {
    lastUpdateDateTimeUTC: new Date().toUTCString(),
    courses: JSON.parse(readFile('config_files/courses.json')),
    version
  };

  await processCourses(templateData.courses);

  if (DEBUG) {
    fs.writeFileSync('output/json/data.json', JSON.stringify(templateData, null, 2));
  }

  const templates = JSON.parse(readFile('config_files/templates.json'));

  await renderGzipTemplates(templates, templateData);
  await putS3Objects(templates);
  await putS3Object(
    'courses.json',
    await util.promisify(zlib.gzip)(JSON.stringify(templateData.courses, null, 2)),
    'application/json',
    'gzip'
  );
};

(async () => {
  process.env.AWS_LAMBDA_FUNCTION_NAME || this.lambdaHandler();
})();
