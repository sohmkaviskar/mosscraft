// Generates docs/activity.svg and updates the hoverable activity section in README.md from git log.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const REPO_URL = 'https://github.com/sohmkaviskar/mosscraft';
const raw = execSync('git log --date=short --format="%H|%ad|%s"', { encoding: 'utf8' }).trim();
const commits = raw ? raw.split(/\r?\n/).map((line) => {
  const [hash, date, ...rest] = line.split('|');
  return { hash, short: hash.slice(0, 7), date, msg: rest.join('|') };
}) : [];

const byDay = new Map();
for (const c of commits) {
  if (!byDay.has(c.date)) byDay.set(c.date, []);
  byDay.get(c.date).push(c);
}

// Build a 16-week (112-day) GitHub-style SVG heatmap ending on the latest commit date
const latestDate = commits[0] ? new Date(`${commits[0].date}T00:00:00Z`) : new Date();
const endDay = new Date(latestDate);
const endDow = endDay.getUTCDay(); // 0=Sun..6=Sat
const weeks = 16;
const totalDays = (weeks - 1) * 7 + (endDow + 1);
const startDay = new Date(endDay);
startDay.setUTCDate(endDay.getUTCDate() - totalDays + 1);

const cell = 12, gap = 3, step = cell + gap, padX = 34, padY = 24;
const width = padX + weeks * step + 12;
const height = padY + 7 * step + 26;
const palette = ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'];
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

let rects = '';
let monthLabels = '';
let lastMonth = -1;
for (let i = 0; i < totalDays; i++) {
  const d = new Date(startDay);
  d.setUTCDate(startDay.getUTCDate() + i);
  const iso = d.toISOString().slice(0, 10);
  const col = Math.floor(i / 7);
  const row = d.getUTCDay();
  const x = padX + col * step;
  const y = padY + row * step;
  if (row === 0 && d.getUTCMonth() !== lastMonth) {
    lastMonth = d.getUTCMonth();
    monthLabels += `<text x="${x}" y="15" fill="#8b949e" font-size="10" font-family="Segoe UI, sans-serif">${months[lastMonth]}</text>`;
  }
  const list = byDay.get(iso) || [];
  const lvl = list.length === 0 ? 0 : list.length === 1 ? 2 : list.length === 2 ? 3 : 4;
  const tip = list.length
    ? `${iso}: ${list.map((c) => c.msg).join(' | ').replace(/[<>&"]/g, '')}`
    : `${iso}: No commits`;
  rects += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${palette[lvl]}"><title>${tip}</title></rect>`;
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" rx="8" fill="#0d1117" stroke="#30363d"/>
  ${monthLabels}
  <text x="8" y="${padY + 1 * step + 10}" fill="#8b949e" font-size="9" font-family="Segoe UI, sans-serif">Mon</text>
  <text x="8" y="${padY + 3 * step + 10}" fill="#8b949e" font-size="9" font-family="Segoe UI, sans-serif">Wed</text>
  <text x="8" y="${padY + 5 * step + 10}" fill="#8b949e" font-size="9" font-family="Segoe UI, sans-serif">Fri</text>
  ${rects}
  <text x="${padX}" y="${height - 8}" fill="#8b949e" font-size="9" font-family="Segoe UI, sans-serif">MossCraft Commit Activity (${commits.length} commits)</text>
</svg>\n`;

mkdirSync('docs', { recursive: true });
writeFileSync('docs/activity.svg', svg, 'utf8');

// Build hover-to-inspect Markdown badges (GitHub preserves link title="..." tooltips!)
const daysDesc = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
const hoverBadges = daysDesc.map(([date, list]) => {
  const top = list[0];
  const tip = `${date}: ${list.map((c) => c.msg).join(' | ').replace(/"/g, "'")}`;
  return `[🟩 \`${date}\`](${REPO_URL}/commit/${top.hash} "${tip}")`;
}).join(' ');

const logRows = daysDesc.map(([date, list]) => {
  const items = list.map((c) => `[\`${c.short}\`](${REPO_URL}/commit/${c.hash}) ${c.msg}`).join('<br>');
  return `| \`${date}\` | ${list.length} | ${items} |`;
}).join('\n');

const block = `<!-- ACTIVITY:START -->
## Update Activity

![MossCraft Commit Activity](docs/activity.svg)

**Hover any green day** to preview what changed, or click to open the commit on GitHub:

${hoverBadges}

<details>
<summary>📅 Full Daily Changelog (${commits.length} commits)</summary>

| Date | Commits | Updates |
| :--- | :---: | :--- |
${logRows}

</details>
<!-- ACTIVITY:END -->`;

let readme = readFileSync('README.md', 'utf8');
if (/<!-- ACTIVITY:START -->[\s\S]*<!-- ACTIVITY:END -->/.test(readme)) {
  readme = readme.replace(/<!-- ACTIVITY:START -->[\s\S]*<!-- ACTIVITY:END -->/, block);
} else {
  readme = readme.trimEnd() + '\n\n' + block + '\n';
}
writeFileSync('README.md', readme, 'utf8');
console.log(`Updated docs/activity.svg and README.md (${commits.length} commits across ${daysDesc.length} days)`);
