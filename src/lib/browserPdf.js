import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { parseMeeshoPdfBuffer } from './pdfParser.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function parseMeeshoPdfInBrowser(arrayBuffer) {
  return parseMeeshoPdfBuffer(arrayBuffer, pdfjsLib);
}
