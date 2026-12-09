const pdfFileInput = document.getElementById('pdfFile');
const fileInfoElem = document.getElementById('fileInfo');
const outputNameInput = document.getElementById('outputName');
const splitOrderSelect = document.getElementById('splitOrder');
const fitA4Checkbox = document.getElementById('fitA4Portrait');
const convertBtn = document.getElementById('convertBtn');
const progressBar = document.getElementById('progress-bar');
const statusElem = document.getElementById('status');

let selectedFile = null;
let loadedPageCount = 0;

pdfFileInput.addEventListener('change', async function () {
  const file = this.files && this.files[0];
  statusElem.textContent = '';
  progressBar.style.width = '0%';
  selectedFile = file || null;
  loadedPageCount = 0;

  if (!selectedFile) {
    fileInfoElem.textContent = '';
    return;
  }

  if (!outputNameInput.value.trim()) {
    outputNameInput.value = selectedFile.name.replace(/\.pdf$/i, '') + '_split';
  }

  try {
    const bytes = await selectedFile.arrayBuffer();
    const doc = await PDFLib.PDFDocument.load(bytes);
    loadedPageCount = doc.getPageCount();
    fileInfoElem.textContent = `選択中：${selectedFile.name}（全${loadedPageCount}ページ → 分割後 ${loadedPageCount * 2}ページ予定）`;
  } catch (err) {
    console.error(err);
    fileInfoElem.textContent = `選択中：${selectedFile.name}`;
    statusElem.textContent = 'PDFのページ数取得に失敗しました。ファイルを確認してください。';
  }
});

function appendHalfPage(outDoc, embeddedPage, half, fitA4) {
  const A4_WIDTH = 595.28;
  const A4_HEIGHT = 841.89;

  const { width: fullW, height: fullH } = embeddedPage.size();
  const halfW = fullW / 2;
  const halfH = fullH;
  const clipX = half === 'left' ? 0 : halfW;

  if (fitA4) {
    const page = outDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    const scale = Math.min(A4_WIDTH / halfW, A4_HEIGHT / halfH);
    const drawW = halfW * scale;
    const drawH = halfH * scale;
    const offsetX = (A4_WIDTH - drawW) / 2;
    const offsetY = (A4_HEIGHT - drawH) / 2;

    // クリップ領域で左半分または右半分だけを描画
    page.pushOperators(
      PDFLib.pushGraphicsState(),
      PDFLib.rectangle(offsetX, offsetY, drawW, drawH),
      PDFLib.clip(),
      PDFLib.endPath()
    );

    page.drawPage(embeddedPage, {
      x: offsetX - clipX * scale,
      y: offsetY,
      width: fullW * scale,
      height: fullH * scale
    });

    page.pushOperators(PDFLib.popGraphicsState());
  } else {
    const page = outDoc.addPage([halfW, halfH]);

    page.pushOperators(
      PDFLib.pushGraphicsState(),
      PDFLib.rectangle(0, 0, halfW, halfH),
      PDFLib.clip(),
      PDFLib.endPath()
    );

    page.drawPage(embeddedPage, {
      x: -clipX,
      y: 0,
      width: fullW,
      height: fullH
    });

    page.pushOperators(PDFLib.popGraphicsState());
  }
}

convertBtn.addEventListener('click', async () => {
  if (!selectedFile) {
    statusElem.textContent = 'PDFファイルを選択してください。';
    return;
  }

  try {
    statusElem.textContent = '左右に分割中…';
    progressBar.style.width = '0%';

    const srcBytes = await selectedFile.arrayBuffer();
    const srcDoc = await PDFLib.PDFDocument.load(srcBytes);
    const outDoc = await PDFLib.PDFDocument.create();

    const pages = srcDoc.getPages();
    const order = splitOrderSelect.value; // 'ltr' or 'rtl'
    const fitA4 = fitA4Checkbox.checked;

    for (let i = 0; i < pages.length; i++) {
      const srcPage = pages[i];
      const { width, height } = srcPage.getSize();
      const boundingBox = { left: 0, bottom: 0, right: width, top: height };
      const embedded = await outDoc.embedPage(srcPage, boundingBox);

      if (order === 'rtl') {
        appendHalfPage(outDoc, embedded, 'right', fitA4);
        appendHalfPage(outDoc, embedded, 'left', fitA4);
      } else {
        appendHalfPage(outDoc, embedded, 'left', fitA4);
        appendHalfPage(outDoc, embedded, 'right', fitA4);
      }

      progressBar.style.width = `${Math.floor(((i + 1) / pages.length) * 100)}%`;
      await new Promise(r => setTimeout(r, 10));
    }

    statusElem.textContent = 'PDFを生成中…';
    const outBytes = await outDoc.save();
    const blob = new Blob([outBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);

    const rawName = outputNameInput.value.trim() || 'a3_split';
    const safeName = rawName.replace(/\.pdf$/i, '');

    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    statusElem.textContent = `完了！全${pages.length * 2}ページのPDFをダウンロードしました。`;
  } catch (err) {
    console.error(err);
    statusElem.textContent = `エラーが発生しました: ${err.message}`;
  }
});