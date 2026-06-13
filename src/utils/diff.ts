export interface DiffHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  content: string;
}

export interface DiffFile {
  oldPath: string;
  newPath: string;
  hunks: DiffHunk[];
}

const FILE_HEADER_RE = /^diff --git a\/(.+?) b\/(.+)$/;
const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export function parseDiff(diffText: string): DiffFile[] {
  const files: DiffFile[] = [];
  const lines = diffText.split('\n');

  let currentFile: DiffFile | null = null;
  let currentHunk: DiffHunk | null = null;
  let hunkContent: string[] = [];

  function flushHunk(): void {
    if (currentHunk && currentFile) {
      currentHunk.content = hunkContent.join('\n');
      currentFile.hunks.push(currentHunk);
      currentHunk = null;
      hunkContent = [];
    }
  }

  function flushFile(): void {
    flushHunk();
    if (currentFile) {
      files.push(currentFile);
      currentFile = null;
    }
  }

  for (const line of lines) {
    const fileMatch = FILE_HEADER_RE.exec(line);
    if (fileMatch) {
      flushFile();
      currentFile = {
        oldPath: fileMatch[1]!,
        newPath: fileMatch[2]!,
        hunks: [],
      };
      continue;
    }

    const hunkMatch = HUNK_HEADER_RE.exec(line);
    if (hunkMatch) {
      flushHunk();
      currentHunk = {
        oldStart: parseInt(hunkMatch[1]!, 10),
        oldLines: parseInt(hunkMatch[2] ?? '1', 10),
        newStart: parseInt(hunkMatch[3]!, 10),
        newLines: parseInt(hunkMatch[4] ?? '1', 10),
        content: '',
      };
      hunkContent = [line];
      continue;
    }

    if (currentHunk) {
      hunkContent.push(line);
    }
  }

  flushFile();
  return files;
}

export function truncateDiff(diff: string, maxSize: number): string {
  if (diff.length <= maxSize) {
    return diff;
  }

  const lines = diff.split('\n');
  const fileHeaders: string[] = [];
  const recentChanges: string[] = [];
  let remaining = maxSize;

  // Collect all file header lines
  for (const line of lines) {
    if (line.startsWith('diff --git')) {
      fileHeaders.push(line);
    }
  }

  // Reserve space for header comment + file headers
  const headerPrefix = `... [diff truncated: showing file headers and last ${maxSize} characters]\n\n`;
  const fileHeadersBlock = fileHeaders.join('\n') + '\n\n';
  const overhead = headerPrefix.length + fileHeadersBlock.length;

  remaining = maxSize - overhead;
  if (remaining <= 0) {
    return headerPrefix + fileHeadersBlock.slice(0, maxSize - headerPrefix.length);
  }

  // Fill remaining space with recent changes from the end
  for (let i = lines.length - 1; i >= 0 && remaining > 0; i--) {
    const line = lines[i]!;
    const lineCost = line.length + 1; // +1 for newline
    if (lineCost <= remaining) {
      recentChanges.unshift(line);
      remaining -= lineCost;
    } else {
      break;
    }
  }

  return headerPrefix + fileHeadersBlock + recentChanges.join('\n');
}
