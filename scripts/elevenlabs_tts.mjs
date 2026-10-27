import fs from 'fs';
import path from 'path';
import https from 'https';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const defaultFfmpeg = 'C:\\Users\\mkryo\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.1-full_build\\bin\\ffmpeg.exe';

// .envから環境変数を読み込む（dotenvなしの簡易実装）
for (const envPath of [path.join(repoRoot, '.env'), path.join(__dirname, '.env'), path.join('C:\\Users\\mkryo', '.env')]) {
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (m) process.env[m[1].trim()] = m[2].trim();
    }
  }
}

const API_KEY = process.env.ELEVENLABS_API_KEY;
if (!API_KEY) { console.error('ELEVENLABS_API_KEY が設定されていません'); process.exit(1); }

const MODEL_ID = 'eleven_v3';
const VOICE_ID = '3JDquces8E8bkmvbh6Bc';
const MAX_CHARS = 4500;
const FFMPEG = process.env.FFMPEG_PATH || (fs.existsSync(defaultFfmpeg) ? defaultFfmpeg : 'ffmpeg');

const DATE = process.argv[2] || new Date().toISOString().slice(0, 10);
const OUTPUT_DIR = path.join(repoRoot, 'output', DATE);
const INPUT_FILE = path.join(OUTPUT_DIR, 'news_script_tts.txt');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'news_audio.mp3');

function splitIntoChunks(text, maxChars) {
  const paragraphs = text.split(/\n\n+/);
  const chunks = [];
  let current = '';

  for (const para of paragraphs) {
    if ((current + '\n\n' + para).length > maxChars) {
      if (current) chunks.push(current.trim());
      current = para;
    } else {
      current = current ? current + '\n\n' + para : para;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function ttsRequest(text, chunkIndex) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      text,
      model_id: MODEL_ID,
      voice_settings: {
        stability: 0.5,
        similarity_boost: 0.8,
        style: 0.5,
        use_speaker_boost: true
      }
    });

    const options = {
      hostname: 'api.elevenlabs.io',
      path: `/v1/text-to-speech/${VOICE_ID}?output_format=mp3_44100_128`,
      method: 'POST',
      headers: {
        'xi-api-key': API_KEY,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    };

    const req = https.request(options, (res) => {
      if (res.statusCode !== 200) {
        let err = '';
        res.on('data', d => err += d);
        res.on('end', () => reject(new Error(`HTTP ${res.statusCode}: ${err}`)));
        return;
      }
      const chunks = [];
      res.on('data', d => chunks.push(d));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        const tmpFile = path.join(OUTPUT_DIR, `chunk_${chunkIndex}.mp3`);
        fs.writeFileSync(tmpFile, buf);
        console.log(`  チャンク ${chunkIndex + 1}: ${buf.length} bytes → ${path.basename(tmpFile)}`);
        resolve(tmpFile);
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  if (!fs.existsSync(INPUT_FILE)) {
    console.error(`エラー: ${INPUT_FILE} が見つかりません`);
    process.exit(1);
  }

  const text = fs.readFileSync(INPUT_FILE, 'utf8');
  const chunks = splitIntoChunks(text, MAX_CHARS);

  console.log(`日付: ${DATE}`);
  console.log(`入力: ${INPUT_FILE}`);
  console.log(`テキストを ${chunks.length} チャンクに分割しました。`);
  chunks.forEach((c, i) => console.log(`  チャンク ${i + 1}: ${c.length} 文字`));
  console.log('');

  const tmpFiles = [];
  for (let i = 0; i < chunks.length; i++) {
    console.log(`リクエスト ${i + 1}/${chunks.length} 送信中...`);
    const file = await ttsRequest(chunks[i], i);
    tmpFiles.push(file);
    if (i < chunks.length - 1) await new Promise(r => setTimeout(r, 1000));
  }

  console.log('\n音声ファイルを結合中...');
  if (tmpFiles.length === 1) {
    fs.copyFileSync(tmpFiles[0], OUTPUT_FILE);
  } else {
    const listFile = path.join(OUTPUT_DIR, 'tts_chunks.txt');
    const list = tmpFiles.map(f => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n');
    fs.writeFileSync(listFile, list, 'utf8');
    execFileSync(FFMPEG, ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', OUTPUT_FILE], { stdio: 'inherit' });
    fs.unlinkSync(listFile);
  }

  const combinedSize = fs.statSync(OUTPUT_FILE).size;
  tmpFiles.forEach(f => fs.unlinkSync(f));

  console.log(`\n完了: ${OUTPUT_FILE}`);
  console.log(`ファイルサイズ: ${(combinedSize / 1024).toFixed(1)} KB`);
}

main().catch(err => {
  console.error('エラー:', err.message);
  process.exit(1);
});
