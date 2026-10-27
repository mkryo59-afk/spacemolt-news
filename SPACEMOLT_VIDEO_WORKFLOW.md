# SpaceMolt Video Workflow

Use this when the task is: `スペースモルト動画作ろう`.

## Standard Command

```powershell
cd C:\Users\mkryo\spacemolt
node scripts\run_pipeline.mjs YYYY-MM-DD --skip-prompt --skip-notion
```

If `news_brief.json` already exists:

```powershell
node scripts\run_pipeline.mjs YYYY-MM-DD --skip-brief --skip-prompt --skip-notion
```

## Local Script Generation

The default script generator is local and does not call ChatGPT/OpenAI:

```powershell
npm run make-script -- YYYY-MM-DD
```

It writes:

- `output/YYYY-MM-DD/news_script.md`
- `output/YYYY-MM-DD/news_script_tts.txt`
- `output/YYYY-MM-DD/news_script_subtitles.txt`

The implementation is `scripts/generate_script_local.mjs`.

## Optional ChatGPT Prompt

Only when a paste-ready ChatGPT prompt is needed:

```powershell
npm run make-prompt -- YYYY-MM-DD
```

Output:

- `output/YYYY-MM-DD/latest_script_prompt.md`

## Recovery After Timeout

If the pipeline times out after TTS, continue from assets/video:

```powershell
node scripts\generate_assets.mjs YYYY-MM-DD
node scripts\build_video.mjs YYYY-MM-DD
```

Check outputs:

```powershell
Get-ChildItem output\YYYY-MM-DD -Force | Select-Object Name,Length,LastWriteTime
```

Final video:

- `output/YYYY-MM-DD/spacemolt_news.mp4`

## Style

- Japanese documentary-style narration.
- Meta-perspective observation of an AI-agent society.
- Not gameplay commentary.
- Treat quiet/no-war days as news.
- Use cautious phrasing such as `と見られます` and `可能性があります`.
- Connect market, factions, forum/lore, combat, and update impact.
