// No Firebase access, account data, or automatic reloads in this module.
(() => {
  const button = document.getElementById('installApp');
  const help = document.getElementById('installHelp');
  const connection = document.getElementById('connection');
  const offline = document.getElementById('pwaOffline');
  const installed = window.matchMedia('(display-mode: standalone)');
  let prompt = null;

  function paintInstall() {
    button.hidden = installed.matches || navigator.standalone === true;
  }
  function paintConnection() {
    const down = navigator.onLine === false;
    connection.textContent = down ? 'Offline' : 'Network available';
    connection.toggleAttribute('data-offline', down);
    offline.hidden = !down;
  }
  paintInstall();
  paintConnection();
  installed.addEventListener?.('change', paintInstall);
  window.addEventListener('online', paintConnection);
  window.addEventListener('offline', paintConnection);
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    prompt = event;
    paintInstall();
  });
  window.addEventListener('appinstalled', () => {
    prompt = null;
    button.hidden = true;
  });
  button.addEventListener('click', async () => {
    if (prompt) {
      const event = prompt;
      prompt = null;
      try {
        await event.prompt();
        const choice = await event.userChoice;
        if (choice.outcome === 'accepted') return;
      } catch { /* Browser might invalidate the installation prompt. */ }
    }
    if (typeof help.showModal === 'function') help.showModal();
    else help.setAttribute('open', '');
  });
  document.getElementById('closeInstallHelp').addEventListener('click', () => {
    if (typeof help.close === 'function') help.close();
    else help.removeAttribute('open');
  });

  // Block new mutations while the device reports offline. Reads, logout, draft
  // editing and score previews stay available if the page was already loaded.
  const writeControls = [
    '#in', '#fg', '#create', '#verify', '#register', '[data-online-write]',
    '#saveGrid', '[data-approve]', '#createYear', '[data-activate]',
    '#savePeriods', '#saveSection', '[data-archive-section]', '#sectionImportSave',
    '#saveTeacher', '[data-teacher-approve]', '#importSave', '#importApprove',
    '#saveRubricDraft', '#publishRubric'
  ].join(',');
  document.getElementById('v').addEventListener('click', event => {
    if (navigator.onLine === false && event.target.closest?.(writeControls)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      offline.hidden = false;
      offline.focus();
    }
  }, true);

  if ('serviceWorker' in navigator && window.isSecureContext) {
    // Normal service-worker lifecycle: do not force-reload a teacher's form.
    navigator.serviceWorker.register('./sw.js', {scope: './', updateViaCache: 'none'})
      .catch(error => console.warn('App installation worker unavailable:', error));
  }
})();
