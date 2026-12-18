(() => {
  const button = document.getElementById('enablePwaNotifications');
  const installButton = document.getElementById('installPwaButton');
  let installPrompt = null;
  const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isInstalled() && installButton) installButton.hidden = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    if (installButton && !isInstalled()) installButton.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    if (installButton) installButton.hidden = true;
  });
  installButton?.addEventListener('click', async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
    } else {
      alert('Chromeの右上の︙メニューから「アプリをインストール」または「ホーム画面に追加」を選択してください。');
    }
  });
  const status = document.getElementById('pwaStatus');
  if (!('serviceWorker' in navigator)) {
    if (status) status.textContent = 'このブラウザはService Workerに対応していません。';
    return;
  }
  const say = (message) => { if (status) status.textContent = message; };
  let registration;
  async function setup() {
    if (!('Notification' in window)) throw new Error('このブラウザは通知に対応していません。');
    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('通知が許可されていません。ブラウザのサイト設定を確認してください。');
    await navigator.serviceWorker.register('sw.js', {scope: './'});
    registration = await navigator.serviceWorker.ready;
    if (registration.periodicSync && typeof registration.periodicSync.register === 'function') {
      try {
        await registration.periodicSync.register('task-deadline-check', {minInterval: 15 * 60 * 1000});
        say('PWA通知を有効にしました。バックグラウンド同期はブラウザの判断で不定期に実行されます。');
      } catch (error) {
        say('通知は許可されましたが、定期バックグラウンド同期を登録できませんでした。アプリを開いたときにも期限を確認します。');
      }
    } else {
      say('通知は許可されました。このブラウザは定期バックグラウンド同期に非対応のため、アプリを開いたときに期限を確認します。');
    }
    registration.active?.postMessage({type: 'CHECK_DEADLINES'});
  }
  button?.addEventListener('click', async () => {
    button.disabled = true;
    say('通知を設定しています…');
    try { await setup(); }
    catch (error) { say(error.message || '通知を設定できませんでした。'); }
    finally { button.disabled = false; }
  });
  navigator.serviceWorker.register('sw.js', {scope: './'}).then(async () => {
    registration = await navigator.serviceWorker.ready;
    if ('Notification' in window && Notification.permission === 'granted') {
      registration.active?.postMessage({type: 'CHECK_DEADLINES'});
      if (registration.periodicSync) {
        const tags = await registration.periodicSync.getTags().catch(() => []);
        if (tags.includes('task-deadline-check')) say('PWA通知は有効です。次回の同期時刻はブラウザが決定します。');
      }
    } else {
      say('PWA通知を使うには「PWA通知を有効にする」を押してください。');
    }
  }).catch(() => say('PWA機能を初期化できませんでした。'));
})();