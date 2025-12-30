const fs = require('fs');
const pdfLib = require('pdf-parse');

console.log('Type:', typeof pdfLib);
if (typeof pdfLib === 'object') {
    console.log('Keys:', Object.keys(pdfLib));
}

let dataBuffer = fs.readFileSync('Visibility Tracker.pdf');

if (typeof pdfLib === 'function') {
    pdfLib(dataBuffer).then(function (data) {
        console.log(data.text);
    }).catch(console.error);
} else if (pdfLib.default && typeof pdfLib.default === 'function') {
    pdfLib.default(dataBuffer).then(function (data) {
        console.log(data.text);
    }).catch(console.error);
} else {
    console.log('Could not find function in exports');
}
