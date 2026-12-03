import fs from 'node:fs';
import path from 'node:path';

const srcDir = path.resolve('src');
const forbiddenPatterns = [
  {
    name: 'box-shadow / Tailwind shadow',
    regex: /\bshadow-(?:sm|md|lg|xl|2xl|inner|none|\[[^\]]+\])/g,
  },
  { name: 'inline box-shadow CSS', regex: /\bbox-shadow\s*:/g },
  { name: 'Tailwind gradient', regex: /\bbg-gradient-to-[trbl]{1,2}\b/g },
  { name: 'CSS gradient', regex: /\b(?:linear|radial|conic)-gradient\(/g },
];

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else if (/\.(tsx|ts|css)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

const violations = [];
for (const file of walk(srcDir)) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const rule of forbiddenPatterns) {
      if (rule.regex.test(line)) {
        violations.push(
          `${path.relative(process.cwd(), file)}:${idx + 1} [${rule.name}] ${line.trim()}`,
        );
      }
      rule.regex.lastIndex = 0;
    }
  });
}

if (violations.length > 0) {
  console.error('DESIGN.md check failed:\n' + violations.join('\n'));
  process.exit(1);
}

console.log('DESIGN.md check passed (0 shadow/gradient violations).');
