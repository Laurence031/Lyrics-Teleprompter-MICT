(function(){
  let images = [];
  let currentIndex = -1;
  let outputWin = null;
  let outputReady = false;
  let pendingMessages = [];
  let speed = 1;
  let zoom = 100;
  let direction = 0;

  const listEl = document.getElementById('list');
  const fileInput = document.getElementById('fileInput');
  const nowPlaying = document.getElementById('nowPlaying');
  const connStatus = document.getElementById('connStatus');
  const connText = document.getElementById('connText');
  const previewImg = document.getElementById('previewImg');
  const previewTextBox = document.getElementById('previewTextBox');
  const previewEmpty = document.getElementById('previewEmpty');
  const progressFill = document.getElementById('progressFill');
  const speedSlider = document.getElementById('speedSlider');
  const speedLabel = document.getElementById('speedLabel');
  const zoomSlider = document.getElementById('zoomSlider');
  const zoomLabel = document.getElementById('zoomLabel');
  const scrollUpBtn = document.getElementById('scrollUpBtn');
  const scrollDownBtn = document.getElementById('scrollDownBtn');
  const stopBtn = document.getElementById('stopBtn');

  function uid(){ return 'img_' + Math.random().toString(36).slice(2,9); }

  const previewFrame = document.getElementById('previewFrame');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeColor = c => /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#0369a1';

  function applySlideStyle(box, slide, widthPx, zoom, tailPx) {
    var f = slide.fmt || {};
    var k = (widthPx / 1000) * ((zoom || 100) / 100);
    var m = f.margin == null ? 8 : f.margin;
    box.style.fontFamily = f.family || "Georgia, serif";
    box.style.fontSize = ((f.size || 60) * k) + "px";
    box.style.lineHeight = String(f.lineHeight || 1.25);
    box.style.fontWeight = f.bold === false ? "400" : "700";
    box.style.textAlign = f.align || "center";
    box.style.color = f.color || "#000000";
    box.style.paddingTop = ((f.topMargin == null ? 80 : f.topMargin) * k) + "px";
    box.style.paddingRight = m + "%";
    box.style.paddingLeft = m + "%";
    box.style.paddingBottom = (tailPx || 0) + "px";
  }

  function renderList() {
    listEl.innerHTML = '';
    if (images.length === 0) {
      listEl.innerHTML = '<div class="empty">No slides added yet.<br>Click <b>+ Images</b> or <b>+ Manual Prompt</b> above.</div>';
      return;
    }
    images.forEach((item, index) => {
      const div = document.createElement('div');
      div.className = 'item' + (index === currentIndex ? ' active' : '');
      div.onclick = () => selectSlide(index);

      let thumbHtml;
      let editBtn = '';
      if (item.slideType === 'text') {
        const f = item.fmt || {};
        const tbg = f.bgKind === 'black' ? '#222' : f.bgKind === 'white' ? '#fff'
                  : f.bgKind === 'color' ? safeColor(f.bgColor) : '#e0f2fe';
        thumbHtml = `<div class="thumb-text" style="background:${tbg};color:${safeColor(f.color)}">T</div>`;
        editBtn = `<button title="Edit in Manual Prompt" onclick="event.stopPropagation(); editSlide(${index})">&#9998;</button>`;
      } else {
        thumbHtml = `<img src="${item.src}">`;
      }

      div.innerHTML = `
        ${thumbHtml}
        <div class="meta">
          <div class="name">${esc(item.name)}</div>
          <div class="idx">#${index + 1} &middot; ${item.slideType || 'image'}</div>
        </div>
        <div class="actions">
          ${editBtn}
          <button title="Remove" onclick="event.stopPropagation(); removeSlide(${index})">&times;</button>
        </div>
      `;
      listEl.appendChild(div);
    });
  }

  function loadMsg(item) {
    return {
      type: 'load',
      slideType: item.slideType || 'image',
      src: item.src,
      html: item.html,
      fmt: item.fmt,
      name: item.name
    };
  }

  function updateNowPlaying() {
    const item = images[currentIndex];
    nowPlaying.innerHTML = `${esc(item.name)} <span class="sub">(${currentIndex + 1}/${images.length})</span>`;
  }

  function renderTextPreview(item) {
    previewFrame.style.background = (item.fmt && item.fmt.bgCss) || '#000';
    previewTextBox.innerHTML = item.html || '';
    applySlideStyle(previewTextBox, item, previewFrame.clientWidth || 340, 100, 20);
  }

  function selectSlide(index, opts) {
    if (index < 0 || index >= images.length) return;
    currentIndex = index;
    const item = images[currentIndex];
    updateNowPlaying();

    previewEmpty.style.display = 'none';
    if (item.slideType === 'text') {
      previewImg.style.display = 'none';
      previewTextBox.style.display = 'block';
      renderTextPreview(item);
    } else {
      previewTextBox.style.display = 'none';
      previewFrame.style.background = '#000';
      previewImg.style.display = 'block';
      previewImg.src = item.src;
    }

    const msg = loadMsg(item);
    if (opts && opts.keepScroll) msg.keepScroll = true;   // update of the live slide: don't restart the output
    sendToOutput(msg);
    if (opts && opts.light) {
      const row = listEl.children[index];            // only refresh the name; the full list is rebuilt later
      const nm = row && row.querySelector('.name');
      if (nm) nm.textContent = item.name;
    } else {
      renderList();
    }
  }

  window.removeSlide = function(index) {
    if (index < 0 || index >= images.length) return;
    const removedCurrent = index === currentIndex;
    images.splice(index, 1);

    if (images.length === 0) {
      currentIndex = -1;
      nowPlaying.textContent = 'No image selected';
      previewImg.style.display = 'none';
      previewTextBox.style.display = 'none';
      previewFrame.style.background = '#000';
      previewEmpty.style.display = 'flex';
      renderList();
      return;
    }
    if (removedCurrent) {
      selectSlide(Math.min(index, images.length - 1));
      return;
    }
    // removed some other slide: keep the same slide selected and leave the live output alone
    if (index < currentIndex) currentIndex--;
    updateNowPlaying();
    renderList();
  };

  window.editSlide = function(index) {
    const item = images[index];
    if (!item || item.slideType !== 'text') return;
    if (makerWin && !makerWin.closed) { openMaker(item); return; }
    if (ipc && remoteClients > 0 && lastRemoteClient) {
      ipc.send('to-remote-maker', { type: 'editSlide', slide: item, to: lastRemoteClient });
      return;
    }
    openMaker(item);
  };

  fileInput.onchange = async (e) => {
    const files = Array.from(e.target.files);
    fileInput.value = '';   // lets you add the same file again later
    const results = await Promise.all(files.map(file => new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = evt => resolve({ id: uid(), name: file.name, src: evt.target.result, slideType: 'image' });
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    })));
    results.filter(Boolean).forEach(item => images.push(item));   // keeps the order you picked
    renderList();
    if (currentIndex === -1 && images.length) selectSlide(0);
  };

  function sendToOutput(msg) {
    if (outputWin && !outputWin.closed && outputReady) {
      outputWin.postMessage(msg, '*');
    } else {
      // keep only the newest message of each type (avoids piling up big image payloads)
      pendingMessages = pendingMessages.filter(m => m.type !== msg.type);
      pendingMessages.push(msg);
    }
  }

  // Receive status/progress messages from the Output Window.
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || !d.type) return;
    if (handleMakerMessage(e, d)) return;

    if (d.type === 'ready') {
      outputReady = true;
      connStatus.classList.add('connected');
      connText.textContent = 'Output: Connected';

      if (outputWin && !outputWin.closed) {
        const queue = pendingMessages.splice(0);
        queue.forEach(msg => outputWin.postMessage(msg, '*'));
        if (!queue.some(m => m.type === 'load') && currentIndex >= 0) {
          outputWin.postMessage(loadMsg(images[currentIndex]), '*');
        }

        // Always sync current control values after connection.
        outputWin.postMessage({ type: 'speed', value: speed }, '*');
        outputWin.postMessage({ type: 'zoom', value: zoom }, '*');
        outputWin.postMessage({ type: 'direction', value: direction }, '*');
      }
    }

    if (d.type === 'speedSync') {
      speed = Math.max(0.25, Math.min(4, Number(d.value) || 1));
      speedSlider.value = speed;
      speedLabel.textContent = speed.toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + 'x';
    }

    if (d.type === 'progress') {
      progressFill.style.width = Math.max(0, Math.min(100, d.pct * 100)) + '%';
    }

    if (d.type === 'closed') {
      outputReady = false;
      connStatus.classList.remove('connected');
      connText.textContent = 'Output: not open';
      outputWin = null;
    }

    if (d.type === 'edge') {
      direction = 0;
    }
  });

  // Control buttons
  scrollUpBtn.onclick = () => {
    direction = -1;
    sendToOutput({ type: 'direction', value: -1 });
  };

  scrollDownBtn.onclick = () => {
    direction = 1;
    sendToOutput({ type: 'direction', value: 1 });
  };

  stopBtn.onclick = () => {
    direction = 0;
    sendToOutput({ type: 'stop' });
  };

  // Speed control
  speedSlider.addEventListener('input', () => {
    speed = Number(speedSlider.value);
    speedLabel.textContent = speed.toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + 'x';
    sendToOutput({ type: 'speed', value: speed });
  });

  // Zoom / Display Size control
  function setDisplaySize(value) {
    zoom = Math.max(50, Math.min(200, Number(value) || 100));
    zoomSlider.value = zoom;
    zoomLabel.textContent = zoom + '%';

    document.querySelectorAll('.preset').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.zoom) === zoom);
    });

    sendToOutput({ type: 'zoom', value: zoom });
  }

  zoomSlider.addEventListener('input', () => {
    setDisplaySize(zoomSlider.value);
  });

  // 100% · Fit button
  document.querySelectorAll('.preset').forEach(btn => {
    btn.addEventListener('click', () => {
      setDisplaySize(btn.dataset.zoom);
    });
  });

  // Keyboard controls in the control window
  document.addEventListener('keydown', (e) => {
    // Display-size shortcuts work anywhere in the control window,
    // including when the speed/display slider has focus.
    if (e.key === 'F1' || e.key === 'F2' || e.key === 'F3' || e.key === 'F4') {
      e.preventDefault();

      const displayShortcuts = {
        F1: 75,
        F2: 100,
        F3: 125,
        F4: 150
      };

      setDisplaySize(displayShortcuts[e.key]);
      return;
    }

    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.repeat && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === ' ')) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      direction = direction === 1 ? 0 : 1;
      sendToOutput({ type: direction === 0 ? 'stop' : 'direction', value: direction });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      direction = direction === -1 ? 0 : -1;
      sendToOutput({ type: direction === 0 ? 'stop' : 'direction', value: direction });
    } else if (e.key === ' ') {
      e.preventDefault();
      direction = 0;
      sendToOutput({ type: 'stop' });
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      speed = Math.min(4, Math.round((speed + 0.25) * 20) / 20);
      speedSlider.value = speed;
      speedLabel.textContent = speed.toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + 'x';
      sendToOutput({ type: 'speed', value: speed });
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      speed = Math.max(0.25, Math.round((speed - 0.25) * 20) / 20);
      speedSlider.value = speed;
      speedLabel.textContent = speed.toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + 'x';
      sendToOutput({ type: 'speed', value: speed });
    }
  });

  // ---------- Manual Prompt: Lyrics Maker window ----------
  const MAKER_URL = 'lyrics_maker.html';   // must sit in the same folder as this file
  let makerWin = null;
  let pendingEdit = null;

  function openMaker(editItem) {
    if (makerWin && !makerWin.closed) {
      makerWin.focus();
      if (editItem) makerWin.postMessage({ type: 'editSlide', slide: editItem }, '*');
      return;
    }
    pendingEdit = editItem || null;
    makerWin = window.open(MAKER_URL, 'LyricsMakerWindow', 'width=1180,height=780');
    if (!makerWin) alert('Popup blocked. Please allow popups for this page, then click + Manual Prompt again.');
  }
  document.getElementById('manualBtn').onclick = () => openMaker();

  // ---------- Remote maker (another device on the same Wi-Fi) - works only inside Electron ----------
  let ipc = null, clipboard = null;
  try { const el = require('electron'); ipc = el.ipcRenderer; clipboard = el.clipboard; } catch (e) { /* plain browser */ }
  let remoteInfo = null;
  let remoteClients = 0;
  let lastRemoteClient = null;

  const liveSeq = {};   // pinakabagong live update galing sa bawat maker (para hindi bumalik ang lumang text)
  const hex6 = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : null;
  const clampNum = (v, min, max, d) =>
    (v !== '' && v !== null && isFinite(Number(v))) ? Math.min(max, Math.max(min, Number(v))) : d;

  // Anything that arrives over the network is rebuilt from scratch: only plain text lines
  // and colored spans survive, so nothing can run code inside this window.
  function cleanHtml(dirty) {
    const doc = new DOMParser().parseFromString('<body>' + String(dirty || '') + '</body>', 'text/html');
    const colorOf = el => {
      const m = /^\s*color\s*:\s*(#[0-9a-f]{6})\s*;?\s*$/i.exec(el.getAttribute('style') || '');
      return m ? m[1] : null;
    };
    let out = '';
    Array.from(doc.body.children).slice(0, 3000).forEach(div => {
      if (div.tagName !== 'DIV') return;
      const dc = colorOf(div);
      let inner = '';
      div.childNodes.forEach(n => {
        if (n.nodeType === 3) inner += esc(n.textContent);
        else if (n.nodeType === 1 && n.tagName === 'SPAN' && colorOf(n))
          inner += '<span style="color:' + colorOf(n) + '">' + esc(n.textContent) + '</span>';
        else if (n.nodeType === 1 && !['SCRIPT', 'STYLE'].includes(n.tagName)) inner += esc(n.textContent);
      });
      out += '<div class="' + (div.classList.contains('it') ? 'ln it' : 'ln') + '"' +
             (dc ? ' style="color:' + dc + '"' : '') + '>' + inner + '</div>';
    });
    return out;
  }

  function sanitizeRemoteSlide(sl) {
    if (!sl || typeof sl !== 'object') return null;
    const f = sl.fmt || {};
    const kinds = ['blue', 'black', 'white', 'color', 'image'];
    const bgOk = /^(#[0-9a-f]{6}|url\("data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+"\) center top \/ cover no-repeat, #[0-9a-f]{6})$/i;
    const imgOk = /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/;
    return {
      name: String(sl.name || 'Manual Prompt').slice(0, 120),
      raw: String(sl.raw || '').slice(0, 300000),
      html: cleanHtml(sl.html),
      fmt: {
        font: String(f.font || 'Georgia').slice(0, 40),
        family: String(f.family || 'Georgia, serif').replace(/[^\w\s,'"-]/g, '').slice(0, 200),
        size: clampNum(f.size, 10, 300, 60),
        lineHeight: clampNum(f.lineHeight, 0.8, 3, 1.25),
        margin: clampNum(f.margin, 0, 45, 8),
        topMargin: clampNum(f.topMargin, 0, 500, 80),
        align: f.align === 'left' ? 'left' : 'center',
        bold: f.bold !== false,
        italicParen: !!f.italicParen,
        colonYellow: !!f.colonYellow, colonColor: hex6(f.colonColor) || '#ffd400',
        quoteBlue: !!f.quoteBlue, quoteColor: hex6(f.quoteColor) || '#1a4dff',
        color: hex6(f.color) || '#000000',
        bgKind: kinds.includes(f.bgKind) ? f.bgKind : 'blue',
        bgColor: hex6(f.bgColor) || '#102a43',
        bgImage: imgOk.test(f.bgImage || '') ? f.bgImage : '',
        bgCss: bgOk.test(f.bgCss || '') ? f.bgCss : '#000000'
      }
    };
  }

  // Shared by the local popup maker and the remote (other device) maker.
  // `reply` sends an answer back to whichever maker asked.
  function processMakerMessage(d, reply, isLocal) {
    if (d.type === 'makerReady') {
      if (isLocal && pendingEdit) {
        reply({ type: 'editSlide', slide: pendingEdit });
        pendingEdit = null;
      }
      return true;
    }

    if (d.type === 'saveSlide' && d.slide) {
      if (d.live && typeof d.seq === 'number') {
        const key = typeof d.clientId === 'string' ? d.clientId : 'local';
        if (d.seq <= (liveSeq[key] || 0)) return true;   // an older keystroke arrived late: ignore it
        liveSeq[key] = d.seq;
      }
      const s = isLocal ? d.slide : sanitizeRemoteSlide(d.slide);
      if (!s) return true;
      s.slideType = 'text';
      const replaceId = typeof d.replaceId === 'string' ? d.replaceId : null;
      let idx = replaceId ? images.findIndex(x => x.id === replaceId) : -1;
      let mode;
      if (idx >= 0) {
        s.id = replaceId;
        images[idx] = s;
        mode = 'updated';
      } else {
        s.id = uid();
        images.push(s);
        idx = images.length - 1;
        mode = 'added';
      }
      // a new slide never hijacks the live output; editing the live slide updates it right away.
      // Live typing (d.live) updates in place; only its first message (d.liveStart) puts the slide on the output.
      const wasCurrent = idx === currentIndex;
      if (currentIndex === -1 || wasCurrent || d.liveStart) {
        selectSlide(idx, { keepScroll: mode === 'updated' && wasCurrent, light: !!d.live && !d.liveStart && wasCurrent });
      } else renderList();
      reply({ type: 'saved', id: s.id, mode: mode, live: !!d.live });
      return true;
    }
    return false;
  }

  function handleMakerMessage(e, d) {
    if (!makerWin || e.source !== makerWin) return false;
    return processMakerMessage(d, m => makerWin.postMessage(m, '*'), true);
  }

  // ---------- Web Teleprompter box (click the title to show the URL; Settings inside) ----------
  let rbBuilt = false;
  let rbDirty = false;     // true habang may binabago ka sa Settings, para hindi ma-overwrite
  let rbSaving = false;
  const rb = id => document.getElementById(id);

  function buildRemoteBox(box) {
    box.innerHTML =
      '<div class="rb-head" id="rbHead"><span class="rb-chev">&#9656;</span>' +
        '<span class="rb-title">Web Teleprompter</span></div>' +
      '<div class="rb-body">' +
        '<div class="rb-note">Open this link on another device (same Wi-Fi):</div>' +
        '<div id="rbUrls"></div>' +
        '<div id="rbCount"></div>' +
        '<div class="rb-link" id="rbSetToggle">&#9881; Settings</div>' +
        '<div class="rb-settings" id="rbSettings">' +
          '<label class="rb-check"><input type="checkbox" id="rbEnabled"> Enabled</label>' +
          '<div class="rb-row"><span>Port</span><input type="number" id="rbPort" min="1024" max="65535"></div>' +
          '<div class="rb-row"><span>PIN</span><input type="text" id="rbPin" maxlength="6" inputmode="numeric" autocomplete="off">' +
            '<button id="rbNewPin" title="Make a random PIN">New</button></div>' +
          '<div class="rb-actions"><button class="rb-primary" id="rbSave">Save</button><span class="rb-msg" id="rbMsg"></span></div>' +
          '<div class="rb-note">Saving restarts the server. Devices that are already connected must open the link again.</div>' +
        '</div>' +
      '</div>';

    rb('rbHead').onclick = () => box.classList.toggle('open');
    rb('rbSetToggle').onclick = () => rb('rbSettings').classList.toggle('open');
    ['rbEnabled', 'rbPort', 'rbPin'].forEach(id => {
      rb(id).addEventListener('input', () => { rbDirty = true; rb('rbMsg').textContent = ''; });
      rb(id).addEventListener('change', () => { rbDirty = true; });
    });
    rb('rbNewPin').onclick = () => {
      const n = window.crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
      rb('rbPin').value = String(n).padStart(6, '0');
      rbDirty = true;
    };
    rb('rbSave').onclick = () => {
      const msg = rb('rbMsg');
      const port = Number(rb('rbPort').value);
      const pin = rb('rbPin').value.trim();
      if (!Number.isInteger(port) || port < 1024 || port > 65535) { msg.className = 'rb-msg err'; msg.textContent = 'Port must be 1024 to 65535'; return; }
      if (!/^\d{6}$/.test(pin)) { msg.className = 'rb-msg err'; msg.textContent = 'PIN must be 6 digits'; return; }
      rbSaving = true;
      rbDirty = false;
      msg.className = 'rb-msg';
      msg.textContent = 'Saving...';
      ipc.send('remote-settings-save', { enabled: rb('rbEnabled').checked, port: port, pin: pin });
    };
    rbBuilt = true;
  }

  function renderRemoteBox() {
    const box = document.getElementById('remoteBox');
    if (!box || !remoteInfo) return;
    box.style.display = 'block';
    if (!rbBuilt) buildRemoteBox(box);
    const info = remoteInfo;

    const urls = info.urls || [];
    rb('rbUrls').innerHTML = urls.length
      ? urls.map(u => '<div class="rb-url"><code>' + esc(u) + '</code><button data-copy="' + esc(u) + '">Copy</button></div>').join('')
      : '<div>' + (!info.enabled ? 'Web Teleprompter is off. Turn it on in Settings.'
                 : info.running ? 'No network found. Connect this PC to Wi-Fi / LAN.'
                 : 'The server is not running.') + '</div>';
    rb('rbUrls').querySelectorAll('button[data-copy]').forEach(b => {
      b.onclick = () => {
        try {
          if (clipboard) clipboard.writeText(b.dataset.copy); else navigator.clipboard.writeText(b.dataset.copy);
          b.textContent = 'Copied';
          setTimeout(() => { b.textContent = 'Copy'; }, 1200);
        } catch (err) { /* select the text and copy by hand */ }
      };
    });

    let line = info.running ? (remoteClients > 0 ? remoteClients + ' device(s) connected' : 'No device connected yet') : '';
    if (info.running && info.boundPort && info.boundPort !== info.port) line += ' \u00b7 port ' + info.port + ' was busy, using ' + info.boundPort;
    rb('rbCount').textContent = line;

    if (!rbDirty) {
      rb('rbEnabled').checked = !!info.enabled;
      rb('rbPort').value = info.port;
      rb('rbPin').value = info.pin;
    }

    const msg = rb('rbMsg');
    if (info.error) { msg.className = 'rb-msg err'; msg.textContent = info.error; rbSaving = false; }
    else if (rbSaving) { msg.className = 'rb-msg ok'; msg.textContent = 'Saved'; rbSaving = false; }
  }

  if (ipc) {
    ipc.on('remote-maker-msg', (_ev, d) => {
      if (!d || typeof d.type !== 'string') return;
      const cid = typeof d.clientId === 'string' ? d.clientId.slice(0, 40) : null;
      if (cid) lastRemoteClient = cid;
      processMakerMessage(d, m => ipc.send('to-remote-maker', Object.assign({}, m, { to: cid })), false);
    });
    ipc.on('remote-count', (_ev, n) => {
      remoteClients = n;
      if (n === 0) lastRemoteClient = null;
      renderRemoteBox();
    });
    ipc.on('remote-info', (_ev, info) => { remoteInfo = info; renderRemoteBox(); });
    ipc.send('remote-info-request');
  }

  window.addEventListener('resize', () => {
    const item = images[currentIndex];
    if (item && item.slideType === 'text') renderTextPreview(item);
  });

  document.getElementById('openOutputBtn').onclick = () => {
    outputReady = false;
    outputWin = window.open('', 'LyricsOutputWindow', 'width=1000,height=600');

    if (!outputWin) {
      connStatus.classList.remove('connected');
      connText.textContent = 'Output: Popup blocked';
      return;
    }

    outputWin.document.open();
    outputWin.document.write(OUTPUT_HTML);
    outputWin.document.close();
    connText.textContent = 'Output: Starting…';
  };

  const FONT_CSS = document.getElementById('embeddedFonts').textContent;

  const OUTPUT_HTML = [
'<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Lyrics Output</title><style>',
FONT_CSS,
'*{box-sizing:border-box;margin:0;padding:0;}',
'html,body{height:100%;background:#000;overflow:hidden;font-family:-apple-system,sans-serif;}',
'html.cursor-hidden, html.cursor-hidden body{cursor:none !important;}',
'#bgLayer{position:fixed;inset:0;z-index:0;background:#000;}',
'#stage{position:fixed;inset:0;z-index:1;overflow-y:auto;overflow-x:hidden;background:transparent;scrollbar-width:none;}',
'#stage::-webkit-scrollbar{width:0;height:0;background:transparent;}',
'#holder{width:100vw;display:flex;justify-content:center;padding-bottom:70vh;}',
'#outCanvas{display:block;image-rendering:auto;}',
'#srcImg{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;top:-9999px;}',
'#textSlide{display:none;width:100%;box-sizing:border-box;overflow-wrap:break-word;}',
'#textSlide .ln{margin:0;}',
'#textSlide .it{font-style:italic;}',
'#overlayBottom{display:none !important;',
'opacity:0;transition:opacity .35s ease;pointer-events:none;z-index:5;}',
'#track{height:3px;background:rgba(255,255,255,.15);border-radius:99px;overflow:hidden;}',
'#fill{height:100%;width:0%;background:#5eead4;transition:width .15s linear;}',
'#empty{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#555;',
'font-size:14px;text-align:center;padding:20px;}',
'</style></head><body>',
'<div id="bgLayer"></div>',
'<div id="stage"><div id="holder"><canvas id="outCanvas" style="display:none;"></canvas></div><div id="textSlide"></div></div>',
'<img id="srcImg">',
'<div id="empty">Waiting for an image from the control window&hellip;</div>',
'<div id="overlayBottom"><div id="track"><div id="fill"></div></div></div>',
'<script>',
'(function(){',
'  var stage=document.getElementById("stage");',
'  var holder=document.getElementById("holder");',
'  var canvas=document.getElementById("outCanvas");',
'  var ctx=canvas.getContext("2d");',
'  var srcImg=document.getElementById("srcImg");',
'  var textSlide=document.getElementById("textSlide");',
'  var empty=document.getElementById("empty");',
'  var ovBottom=document.getElementById("overlayBottom");',
'  var fill=document.getElementById("fill");',
'  var direction=0, speed=1, zoom=100, rafId=null, lastTime=null, lastProgressSent=0;',
'  var hasImage=false, currentType="image", curSlide=null, lastBg="";',
'  var bgLayer=document.getElementById("bgLayer");',
'function applySlideStyle(box, slide, widthPx, zoom, tailPx) {',
'  var f = slide.fmt || {};',
'  var k = (widthPx / 1000) * ((zoom || 100) / 100);',
'  var m = f.margin == null ? 8 : f.margin;',
'  box.style.fontFamily = f.family || "Georgia, serif";',
'  box.style.fontSize = ((f.size || 60) * k) + "px";',
'  box.style.lineHeight = String(f.lineHeight || 1.25);',
'  box.style.fontWeight = f.bold === false ? "400" : "700";',
'  box.style.textAlign = f.align || "center";',
'  box.style.color = f.color || "#000000";',
'  box.style.paddingTop = ((f.topMargin == null ? 80 : f.topMargin) * k) + "px";',
'  box.style.paddingRight = m + "%";',
'  box.style.paddingLeft = m + "%";',
'  box.style.paddingBottom = (tailPx || 0) + "px";',
'}',
'  function refreshText(){',
'    if(currentType!=="text"||!curSlide) return;',
'    var max=stage.scrollHeight-stage.clientHeight;',
'    var ratio=max>0?stage.scrollTop/max:0;',
'    applySlideStyle(textSlide, curSlide, stage.clientWidth||window.innerWidth, zoom, Math.round(window.innerHeight*0.6));',
'    var max2=stage.scrollHeight-stage.clientHeight;',
'    if(max2>0) stage.scrollTop=ratio*max2;',
'  }',
'  function captureAnchor(){',
'    var lines=textSlide.children, top=stage.scrollTop;',
'    for(var i=0;i<lines.length;i++){',
'      var el=lines[i];',
'      if(el.offsetTop+el.offsetHeight>top){',
'        return {i:i, text:el.textContent, frac:(top-el.offsetTop)/Math.max(1,el.offsetHeight)};',
'      }',
'    }',
'    return null;',
'  }',
'  function restoreAnchor(a){',
'    var lines=textSlide.children, n=lines.length;',
'    if(!n) return;',
'    var best=-1, bestD=1e9;',
'    for(var i=0;i<n;i++){',
'      if(lines[i].textContent===a.text){',
'        var dd=Math.abs(i-a.i);',
'        if(dd<bestD){ bestD=dd; best=i; }',
'      }',
'    }',
'    if(best<0) best=Math.min(a.i,n-1);',
'    var el=lines[best];',
'    stage.scrollTop=el.offsetTop+a.frac*el.offsetHeight;',
'  }',
'  function loadTextSlide(d){',
'    var anchor=(d.keepScroll && currentType==="text") ? captureAnchor() : null;',
'    currentType="text"; curSlide=d;',
'    holder.style.display="none"; canvas.style.display="none";',
'    var bgNew=(d.fmt&&d.fmt.bgCss)||"#000";',
'    if(bgNew!==lastBg){ bgLayer.style.background=bgNew; lastBg=bgNew; }',
'    textSlide.innerHTML=d.html||"";',
'    textSlide.style.display="block";',
'    empty.style.display="none";',
'    applySlideStyle(textSlide, d, stage.clientWidth||window.innerWidth, zoom, Math.round(window.innerHeight*0.6));',
'    if(anchor) restoreAnchor(anchor); else stage.scrollTop=0;',
'  }',
'  function draw(){',
'    if(!hasImage || !srcImg.naturalWidth) return;',
'    var dpr = window.devicePixelRatio || 1;',
'    var cssWidth = window.innerWidth * (zoom/100);',
'    var aspect = srcImg.naturalHeight / srcImg.naturalWidth;',
'    var cssHeight = cssWidth * aspect;',
'    var pxWidth = Math.max(1, Math.round(cssWidth * dpr));',
'    var pxHeight = Math.max(1, Math.round(cssHeight * dpr));',
'    var prevScrollTop = stage.scrollTop;',
'    var prevMax = stage.scrollHeight - stage.clientHeight;',
'    var ratio = prevMax > 0 ? prevScrollTop / prevMax : 0;',
'    if(canvas.width !== pxWidth || canvas.height !== pxHeight){',
'      canvas.width = pxWidth; canvas.height = pxHeight;',
'    }',
'    canvas.style.width = cssWidth + "px";',
'    canvas.style.height = cssHeight + "px";',
'    ctx.imageSmoothingEnabled = true;',
'    if("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality = "high";',
'    ctx.clearRect(0,0,canvas.width,canvas.height);',
'    ctx.drawImage(srcImg, 0, 0, canvas.width, canvas.height);',
'    canvas.style.display = "block";',
'    var newMax = stage.scrollHeight - stage.clientHeight;',
'    if(newMax > 0) stage.scrollTop = ratio * newMax;',
'  }',
'  function loadImage(src,name){',
'    currentType = "image";',
'    textSlide.style.display = "none";',
'    holder.style.display = "flex";',
'    bgLayer.style.background = "#000"; lastBg = "#000";',
'    hasImage = false;',
'    srcImg.onload = function(){',
'      hasImage = true;',
'      empty.style.display = "none";',
'      draw();',
'      stage.scrollTop = 0;',
'    };',
'    srcImg.src = src;',
'  }',
'  var resizeTimer=null;',
'  window.addEventListener("resize", function(){',
'    clearTimeout(resizeTimer);',
'    resizeTimer = setTimeout(function(){ if(currentType==="text") refreshText(); else draw(); }, 120);',
'  });',
'  function step(ts){',
'    if(lastTime===null) lastTime=ts;',
'    var dt=(ts-lastTime)/1000; lastTime=ts;',
'    var maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);',
'    if(direction!==0 && maxScroll > 0){',
'      var delta = direction * 55 * speed * dt;',
'      stage.scrollTop = Math.max(0, Math.min(maxScroll, stage.scrollTop + delta));',
'      if(stage.scrollTop<=0 && direction<0){ direction=0; notifyEdge(); }',
'      else if(stage.scrollTop>=maxScroll-1 && direction>0){ direction=0; notifyEdge(); }',
'    }',
'    if(ts-lastProgressSent>200){',
'      lastProgressSent=ts;',
'      var maxScroll2 = stage.scrollHeight - stage.clientHeight;',
'      var pct = maxScroll2>0 ? stage.scrollTop/maxScroll2 : 0;',
'      fill.style.width = Math.max(0,Math.min(100,pct*100))+"%";',
'      if(window.opener) window.opener.postMessage({type:"progress", pct: pct}, "*");',
'    }',
'    rafId=requestAnimationFrame(step);',
'  }',
'  function notifyEdge(){ if(window.opener) window.opener.postMessage({type:"edge"}, "*"); }',
'  function start(){ if(rafId===null){ lastTime=null; rafId=requestAnimationFrame(step); } }',
'  window.addEventListener("message", function(e){',
'    var d=e.data; if(!d||!d.type) return;',
'    if(d.type==="load"){',
'      if(d.slideType==="text") loadTextSlide(d);',
'      else loadImage(d.src, d.name);',
'    }',
'    else if(d.type==="speed"){',
'      speed=d.value;',
'    }',
'    else if(d.type==="zoom"){ zoom=d.value; if(currentType==="text") refreshText(); else draw(); }',
'    else if(d.type==="direction"){ direction=d.value; }',
'    else if(d.type==="stop"){ direction=0; }',
'  });',
'  document.addEventListener("keydown", function(e){',
'    if(e.repeat) return;',
'    switch(e.key){',
'      case "ArrowDown": e.preventDefault(); direction = direction===1?0:1; break;',
'      case "ArrowUp": e.preventDefault(); direction = direction===-1?0:-1; break;',
'      case " ": e.preventDefault(); direction=0; break;',
'      case "+": case "=":',
'        e.preventDefault();',
'        speed=Math.min(4, Math.round((speed+0.25)*20)/20);',
'        if(window.opener) window.opener.postMessage({type:"speedSync", value:speed}, "*");',
'        break;',
'      case "-": case "_":',
'        e.preventDefault();',
'        speed=Math.max(0.25, Math.round((speed-0.25)*20)/20);',
'        if(window.opener) window.opener.postMessage({type:"speedSync", value:speed}, "*");',
'        break;',
'      case "f": case "F":',
'        if(!document.fullscreenElement){ document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function(){}); }',
'        else { document.exitFullscreen && document.exitFullscreen(); }',
'        break;',
'    }',
'  });',
'  stage.addEventListener("wheel", function(){ direction=0; }, {passive:true});',
'  var cursorTimer=null;',
'  function showCursor(){',
'    document.documentElement.classList.remove("cursor-hidden");',
'    clearTimeout(cursorTimer);',
'    cursorTimer=setTimeout(function(){',
'      document.documentElement.classList.add("cursor-hidden");',
'    }, 0);',
'  }',
'  document.addEventListener("mousemove", showCursor);',
'  document.addEventListener("mousedown", showCursor);',
'  document.addEventListener("touchstart", showCursor, {passive:true});',
'  showCursor();',
'  window.addEventListener("beforeunload", function(){',
'    if(window.opener) window.opener.postMessage({type:"closed"}, "*");',
'  });',
'  start();',
'  if(window.opener) window.opener.postMessage({type:"ready"}, "*");',
'})();',
'<\/script>',
'</body></html>'
  ].join('\n');

  renderList();
})();
