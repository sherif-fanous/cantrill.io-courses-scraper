const fs = require('fs');
const path = require('path');

exports.readFile = (relativePath) => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
