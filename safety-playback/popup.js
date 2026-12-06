const button = document.querySelector('button');
const status = document.querySelector('[role="status"]');

async function update(toggle = false) {
  button.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const result = await chrome.tabs.sendMessage(tab.id, {
      type: toggle ? 'kuSafetyTogglePlayback' : 'kuSafetyPlaybackStatus'
    });
    button.textContent = result.label;
    status.textContent = result.status || '재생 창이 열리도록 안전교육 사이트의 팝업을 허용하세요.';
    button.disabled = false;
  } catch {
    button.disabled = true;
    status.textContent = '로그인한 안전교육 수강 목록에서 다시 열어 주세요. 확장을 방금 업데이트했다면 수강 목록을 새로고침하세요.';
  }
}

button.addEventListener('click', () => update(true));
update();
