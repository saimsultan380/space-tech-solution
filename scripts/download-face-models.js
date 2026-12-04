const https = require('https');
const fs = require('fs');
const path = require('path');

const MODEL_BASE_URL = 'https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/';
const OUTPUT_DIR = path.join(__dirname, '..', 'public', 'models');

const MODEL_FILES = [
  'tiny_face_detector_model-weights_manifest.json',
  'tiny_face_detector_model-shard1',
  'face_landmark_68_model-weights_manifest.json',
  'face_landmark_68_model-shard1',
  'face_recognition_model-weights_manifest.json',
  'face_recognition_model-shard1',
  'face_recognition_model-shard2',
  'ssd_mobilenetv1_model-weights_manifest.json',
  'ssd_mobilenetv1_model-shard1',
  'ssd_mobilenetv1_model-shard2',
];

// Create output directory if it doesn't exist
if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  console.log(`✅ Created directory: ${OUTPUT_DIR}`);
}

function downloadFile(filename) {
  return new Promise((resolve, reject) => {
    const url = MODEL_BASE_URL + filename;
    const outputPath = path.join(OUTPUT_DIR, filename);

    console.log(`📥 Downloading: ${filename}...`);

    https.get(url, (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`Failed to download ${filename}: ${response.statusCode}`));
        return;
      }

      const fileStream = fs.createWriteStream(outputPath);
      response.pipe(fileStream);

      fileStream.on('finish', () => {
        fileStream.close();
        console.log(`✅ Downloaded: ${filename}`);
        resolve();
      });

      fileStream.on('error', (err) => {
        fs.unlink(outputPath, () => {});
        reject(err);
      });
    }).on('error', reject);
  });
}

async function downloadAllModels() {
  console.log('🚀 Starting face recognition model download...\n');

  try {
    for (const filename of MODEL_FILES) {
      await downloadFile(filename);
    }

    console.log('\n✨ All models downloaded successfully!');
    console.log(`📁 Models location: ${OUTPUT_DIR}`);
    console.log('\n🎉 Face recognition is ready to use!');
  } catch (error) {
    console.error('\n❌ Error downloading models:', error.message);
    process.exit(1);
  }
}

downloadAllModels();
