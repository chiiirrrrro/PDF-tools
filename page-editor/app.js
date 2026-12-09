if (window.pdfjsLib && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

const pdfFileInput = document.getElementById('pdfFile');
const pagesContainer = document.getElementById('pages-container');
const pageSummary = document.getElementById('pageSummary');
const outputNameInput = document.getElementById('outputName');
const rotateAllBtn = document.getElementById('rotateAllBtn');
const restoreAllBtn = document.getElementById('restoreAllBtn');
const saveBtn = document.getElementById('saveBtn');
const progressBar = document.getElementById('progress-bar');
const statusElem = document.getElementById('status');
const previewModal = document.getElementById('preview-modal');
const modalPreviewImg = document.getElementById('modal-preview-img');
const modalPreviewCaption = document.getElementById('modal-preview-caption');
const closeModalBtn = document.getElementById('closeModalBtn');

let sourcePdfBytes = null;
let pdfJsDoc = null;
let pageItems = []; // { originalPageIndex: 0, rotation: 0, deleted: false }
const thumbCache = new Map();

function normalizeAngle(deg) {
  return ((deg % 360) + 360) % 360;
}

function closePreviewModal() {
  if (!previewModal) return;
  previewModal.style.display = 'none';
  if (modalPreviewImg) {
    modalPreviewImg.classList.remove('has-src');
    modalPreviewImg.removeAttribute('src');
  }
}

function setModalImage(src) {
  if (!modalPreviewImg) return;
  if (!src) {
    modalPreviewImg.classList.remove('has-src');
    modalPreviewImg.removeAttribute('src');
  } else {
    modalPreviewImg.src = src;
    modalPreviewImg.classList.add('has-src');
  }
}

function openPreviewModalLoading(captionText, fallbackSrc = '') {
  if (!previewModal) return;
  setModalImage(fallbackSrc);
  if (modalPreviewCaption) {
    modalPreviewCaption.textContent = fallbackSrc
      ? `${captionText}（高画質プレビューを読み込み中…）`
      : `${captionText}（プレビューを読み込み中…）`;
  }
  previewModal.style.display = 'flex';
}

function openPreviewModalDone(src, captionText) {
  if (!previewModal) return;
  setModalImage(src);
  if (modalPreviewCaption) {
    modalPreviewCaption.textContent = src ? captionText : `${captionText}（プレビューを表示できませんでした）`;
  }
  previewModal.style.display = 'flex';
}

if (closeModalBtn) {
  closeModalBtn.addEventListener('click', closePreviewModal);
}

if (previewModal) {
  previewModal.addEventListener('click', (e) => {
    if (e.target === previewModal) {
      closePreviewModal();
    }
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && previewModal && previewModal.style.display === 'flex') {
    closePreviewModal();
  }
});

async function getRenderedPageDataUrl(originalPageIndex, extraRotation = 0, scale = 0.25) {
  if (!pdfJsDoc) return null;
  const rot = normalizeAngle(extraRotation);
  const cacheKey = `${originalPageIndex}_${rot}_${scale}`;
  if (thumbCache.has(cacheKey)) {
    return thumbCache.get(cacheKey);
  }

  const page = await pdfJsDoc.getPage(originalPageIndex + 1);
  const baseViewport = page.getViewport({ scale });
  const viewport = page.getViewport({
    scale,
    rotation: normalizeAngle(baseViewport.rotation + rot)
  });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  await page.render({ canvasContext: ctx, viewport }).promise;

  const dataUrl = canvas.toDataURL('image/png');
  thumbCache.set(cacheKey, dataUrl);
  return dataUrl;
}

function updateSummary() {
  if (!pageSummary) return;
  if (pageItems.length === 0) {
    pageSummary.textContent = '';
    return;
  }
  const activeCount = pageItems.filter(item => !item.deleted).length;
  const deletedCount = pageItems.length - activeCount;
  pageSummary.textContent = `全${pageItems.length}ページ（出力対象：${activeCount}ページ / 削除予定：${deletedCount}ページ）`;
}

function renderPages() {
  pagesContainer.innerHTML = '';

  if (pageItems.length === 0) {
    pagesContainer.innerHTML = '<p class="empty-msg">上の「PDFファイルを選択」からPDFを読み込んでください。</p>';
    updateSummary();
    return;
  }

  let outputPageNum = 0;

  pageItems.forEach((item, index) => {
    const row = document.createElement('div');
    if (item.deleted) {
      row.classList.add('is-deleted');
    }

    if (!item.deleted) {
      outputPageNum++;
    }

    const infoDiv = document.createElement('div');
    infoDiv.className = 'page-info';

    const thumbImg = document.createElement('img');
    thumbImg.className = 'page-thumb';
    thumbImg.alt = `${item.originalPageIndex + 1}p`;
    thumbImg.title = 'タップで拡大表示';

    const displayPageLabel = item.deleted
      ? `元 ${item.originalPageIndex + 1} ページ目（削除予定）`
      : `${outputPageNum}ページ目（元 ${item.originalPageIndex + 1} ページ目）`;

    getRenderedPageDataUrl(item.originalPageIndex, item.rotation, 0.25)
      .then(dataUrl => {
        if (dataUrl) {
          thumbImg.src = dataUrl;
        }
      })
      .catch(err => {
        console.error('サムネイル描画エラー:', err);
      });

    thumbImg.addEventListener('click', async () => {
      const currentThumbSrc = thumbImg.getAttribute('src') || '';
      openPreviewModalLoading(displayPageLabel, currentThumbSrc);

      try {
        const largeUrl = await getRenderedPageDataUrl(item.originalPageIndex, item.rotation, 1.5);
        openPreviewModalDone(largeUrl || currentThumbSrc, displayPageLabel);
      } catch (err) {
        console.error('拡大プレビュー描画エラー:', err);
        openPreviewModalDone(currentThumbSrc, displayPageLabel);
      }
    });
    infoDiv.appendChild(thumbImg);

    const badge = document.createElement('span');
    badge.className = 'page-badge';
    badge.textContent = item.deleted ? `元${item.originalPageIndex + 1}p` : `${outputPageNum}ページ目`;
    infoDiv.appendChild(badge);

    const meta = document.createElement('span');
    meta.className = item.deleted ? 'page-meta deleted-label' : 'page-meta';
    if (item.deleted) {
      meta.textContent = `（元 ${item.originalPageIndex + 1} ページ目・削除予定）`;
    } else {
      const rotText = item.rotation === 0 ? '回転なし' : `回転: +${item.rotation}°`;
      meta.textContent = `（元 ${item.originalPageIndex + 1} ページ目 / ${rotText}）`;
    }
    infoDiv.appendChild(meta);

    row.appendChild(infoDiv);

    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'row-actions';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.textContent = '↑';
    upBtn.className = 'neutral-btn small-btn';
    upBtn.disabled = index === 0;
    upBtn.style.opacity = index === 0 ? '0.4' : '1';
    upBtn.addEventListener('click', () => {
      if (index > 0) {
        [pageItems[index - 1], pageItems[index]] = [pageItems[index], pageItems[index - 1]];
        renderPages();
      }
    });
    actionsDiv.appendChild(upBtn);

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.textContent = '↓';
    downBtn.className = 'neutral-btn small-btn';
    downBtn.disabled = index === pageItems.length - 1;
    downBtn.style.opacity = index === pageItems.length - 1 ? '0.4' : '1';
    downBtn.addEventListener('click', () => {
      if (index < pageItems.length - 1) {
        [pageItems[index + 1], pageItems[index]] = [pageItems[index], pageItems[index + 1]];
        renderPages();
      }
    });
    actionsDiv.appendChild(downBtn);

    const rotLeftBtn = document.createElement('button');
    rotLeftBtn.type = 'button';
    rotLeftBtn.textContent = '↺90°';
    rotLeftBtn.className = 'secondary-btn small-btn';
    rotLeftBtn.disabled = item.deleted;
    rotLeftBtn.addEventListener('click', () => {
      item.rotation = normalizeAngle(item.rotation - 90);
      renderPages();
    });
    actionsDiv.appendChild(rotLeftBtn);

    const rotRightBtn = document.createElement('button');
    rotRightBtn.type = 'button';
    rotRightBtn.textContent = '↻90°';
    rotRightBtn.className = 'secondary-btn small-btn';
    rotRightBtn.disabled = item.deleted;
    rotRightBtn.addEventListener('click', () => {
      item.rotation = normalizeAngle(item.rotation + 90);
      renderPages();
    });
    actionsDiv.appendChild(rotRightBtn);

    const toggleDelBtn = document.createElement('button');
    toggleDelBtn.type = 'button';
    toggleDelBtn.textContent = item.deleted ? '復元' : '削除';
    toggleDelBtn.className = item.deleted ? 'neutral-btn small-btn' : 'danger-btn small-btn';
    toggleDelBtn.addEventListener('click', () => {
      item.deleted = !item.deleted;
      renderPages();
    });
    actionsDiv.appendChild(toggleDelBtn);

    row.appendChild(actionsDiv);
    pagesContainer.appendChild(row);
  });

  updateSummary();
}

pdfFileInput.addEventListener('change', async function () {
  const file = this.files && this.files[0];
  statusElem.textContent = '';
  progressBar.style.width = '0%';
  thumbCache.clear();
  pdfJsDoc = null;
  closePreviewModal();

  if (!file) {
    sourcePdfBytes = null;
    pageItems = [];
    renderPages();
    return;
  }

  if (!outputNameInput.value.trim()) {
    outputNameInput.value = file.name.replace(/\.pdf$/i, '') + '_edited';
  }

  try {
    sourcePdfBytes = await file.arrayBuffer();
    const pdfDoc = await PDFLib.PDFDocument.load(sourcePdfBytes);
    const count = pdfDoc.getPageCount();

    if (window.pdfjsLib) {
      const jsBuffer = sourcePdfBytes.slice(0);
      try {
        pdfJsDoc = await pdfjsLib.getDocument({ data: jsBuffer }).promise;
      } catch (workerErr) {
        console.warn('ワーカーあり読み込みに失敗、disableWorkerで再試行:', workerErr);
        const fallbackBuffer = sourcePdfBytes.slice(0);
        pdfJsDoc = await pdfjsLib.getDocument({ data: fallbackBuffer, disableWorker: true }).promise;
      }
    } else {
      statusElem.textContent = 'プレビュー用ライブラリ（pdf.js）を読み込めませんでした。ページ操作と保存は可能です。';
    }

    pageItems = Array.from({ length: count }, (_, idx) => ({
      originalPageIndex: idx,
      rotation: 0,
      deleted: false
    }));

    renderPages();
  } catch (err) {
    console.error(err);
    statusElem.textContent = 'PDFの読み込みに失敗しました。';
  }
});

rotateAllBtn.addEventListener('click', () => {
  pageItems.forEach(item => {
    if (!item.deleted) {
      item.rotation = normalizeAngle(item.rotation + 90);
    }
  });
  renderPages();
});

restoreAllBtn.addEventListener('click', () => {
  pageItems.forEach(item => {
    item.deleted = false;
  });
  renderPages();
});

saveBtn.addEventListener('click', async () => {
  if (!sourcePdfBytes || pageItems.length === 0) {
    statusElem.textContent = 'PDFファイルを選択してください。';
    return;
  }

  const activeItems = pageItems.filter(item => !item.deleted);
  if (activeItems.length === 0) {
    statusElem.textContent = '出力対象となるページがありません。削除を解除してください。';
    return;
  }

  try {
    statusElem.textContent = 'PDFを作成中…';
    progressBar.style.width = '0%';

    const srcDoc = await PDFLib.PDFDocument.load(sourcePdfBytes);
    const outDoc = await PDFLib.PDFDocument.create();

    for (let i = 0; i < activeItems.length; i++) {
      const target = activeItems[i];
      const [copiedPage] = await outDoc.copyPages(srcDoc, [target.originalPageIndex]);
      const currentRot = copiedPage.getRotation().angle;
      copiedPage.setRotation(PDFLib.degrees(normalizeAngle(currentRot + target.rotation)));
      outDoc.addPage(copiedPage);

      progressBar.style.width = `${Math.floor(((i + 1) / activeItems.length) * 100)}%`;
      await new Promise(r => setTimeout(r, 10));
    }

    const outBytes = await outDoc.save();
    const blob = new Blob([outBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);

    const rawTitle = outputNameInput.value.trim() || 'edited_pages';
    const safeTitle = rawTitle.replace(/\.pdf$/i, '');

    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    statusElem.textContent = '完了！PDFをダウンロードしました。';
  } catch (err) {
    console.error(err);
    statusElem.textContent = `エラーが発生しました: ${err.message}`;
  }
});

renderPages();
