import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';

const zip = new yazl.ZipFile();
const done = pipeline(zip.outputStream, createWriteStream('hello.mcpb'));
for (const file of ['manifest.json', 'server.cjs']) zip.addFile('examples/hello/' + file, file);
zip.end();
await done;
