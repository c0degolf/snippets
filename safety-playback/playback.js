(() => {
  const key = 'kuSafetyPlayback.v1';
  const videoPath = '/ushm/edu/contentsViewPopAvi.do';
  const read = (storage = sessionStorage) => JSON.parse(storage.getItem(key));
  const write = (state, storage = sessionStorage) => storage.setItem(key, JSON.stringify(state));

  if (location.pathname === videoPath) {
    const video = document.querySelector('#imgplayer');
    const opener = window.opener;
    if (!video || !opener) return;

    let storage;
    try {
      if (opener.location.origin !== location.origin) return;
      storage = opener.sessionStorage;
    } catch {
      return;
    }

    const id = new URLSearchParams(location.search).get('scheduleMemberProgressNo');
    const attempt = read(storage)?.pending;
    if (!attempt || attempt.id !== id) return;

    const isCurrent = () => read(storage)?.pending?.token === attempt.token;
    function report(status) {
      if (isCurrent()) {
        opener.postMessage({ type: 'kuSafetyVideoStatus', token: attempt.token, status }, location.origin);
      }
    }

    report('opened');
    video.addEventListener('playing', () => report('playing'));
    video.addEventListener('error', () => report('error'));
    window.addEventListener('pagehide', () => {
      if (!read(storage)?.pending?.ended) report('closed');
    }, { once: true });

    video.addEventListener('ended', (event) => {
      const current = read(storage);
      if (!event.isTrusted || current?.pending?.token !== attempt.token) return;
      current.pending.ended = true;
      write(current, storage);
      report('ended');
    });

    // Let the site's player initialize its source and restore its saved position.
    setTimeout(async () => {
      if (video.error) {
        report('error');
        return;
      }
      if (!isCurrent() || !video.paused || video.ended) return;

      const button = document.createElement('button');
      button.type = 'button';
      button.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;padding:10px';

      const wasMuted = video.muted;
      try {
        await video.play();
        return;
      } catch (error) {
        if (error.name === 'NotAllowedError' && !wasMuted) {
          video.muted = true;
          try {
            await video.play();
            button.textContent = '소리 켜기';
            button.onclick = async () => {
              video.muted = false;
              try {
                await video.play();
                button.remove();
              } catch {
                video.muted = true;
                button.textContent = '소리 켜기 다시 시도';
              }
            };
            document.body.append(button);
            return;
          } catch {
            video.muted = wasMuted;
          }
        }
      }

      if (!isCurrent() || !video.paused || video.ended) return;
      report('manual');
      button.textContent = '영상 재생';
      button.onclick = async () => {
        try {
          await video.play();
          button.remove();
        } catch {
          button.textContent = '재생 다시 시도';
        }
      };
      document.body.append(button);
    }, 4000);
    return;
  }

  const year = document.querySelector('#cboEduYear');
  const courses = document.querySelector('#divOnLineEduList');
  const progress = document.querySelector('#divProgressInfList');
  if (!year || !courses || !progress) return;

  const panel = document.createElement('div');
  panel.style.cssText = 'display:flex;gap:10px;align-items:center;margin:12px 0';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  panel.append(toggle, status);
  courses.before(panel);

  let state = read();
  let cancelWait;
  let videoTimer;
  let previousYearList;

  function stop(message) {
    cancelWait?.();
    clearTimeout(videoTimer);
    sessionStorage.removeItem(key);
    state = null;
    toggle.textContent = '연속 재생 시작';
    status.textContent = message;
  }

  function waitForContent(element, isReady, onReady, timeoutMessage) {
    const observer = new MutationObserver(check);
    const timer = setTimeout(() => stop(timeoutMessage), 15000);

    cancelWait = () => {
      observer.disconnect();
      clearTimeout(timer);
      cancelWait = undefined;
    };

    function check() {
      if (!isReady()) return;
      cancelWait();
      onReady();
    }

    observer.observe(element, { childList: true, subtree: true, characterData: true });
    check();
  }

  function unwatchedVideos() {
    const videos = [];
    for (const button of progress.querySelectorAll('[onclick], a[href^="javascript:"]')) {
      if (button.matches(':disabled, [aria-disabled="true"]') || !button.getClientRects().length) continue;

      const label = (button.value || button.textContent.trim() || button.getAttribute('aria-label') || '')
        .replace(/\s+/g, '');
      if (label !== '수강하기') continue;

      const handler = [button.getAttribute('onclick'), button.getAttribute('href')].join(' ');
      const id = handler.match(/\bOpenContentViewPopAvi\s*\(\s*['"]?(\d+)['"]?\s*\)/)?.[1];
      if (id) videos.push({ id, button });
    }
    return videos;
  }

  function openVideo(video, courseId) {
    state.pending = { id: video.id, courseId, token: crypto.randomUUID() };
    write(state);
    status.textContent = `${state.completed + 1}번째 미수강 영상 여는 중`;
    videoTimer = setTimeout(() => {
      stop('재생 창을 확인하지 못했습니다. 사이트의 팝업 허용과 로그인 상태를 확인하세요.');
    }, 20000);
    video.button.click();
  }

  function scanCourses(courseButtons, index, finished) {
    if (index >= courseButtons.length) {
      const count = state.completed;
      stop(count ? `미수강 영상 ${count}개 재생을 마쳤습니다.` : '재생할 미수강 동영상이 없습니다.');
      return;
    }

    const course = courseButtons[index];
    const courseId = course.nextElementSibling.value;
    const loadingMessage = '수강 현황을 불러오는 중입니다.';
    course.click();
    if (progress.textContent.trim() !== loadingMessage) {
      stop('교육과정의 수강 현황을 열지 못했습니다. 목록을 새로고침한 뒤 다시 시도하세요.');
      return;
    }

    waitForContent(progress, () => progress.textContent.trim() !== loadingMessage, () => {
      if (!progress.children.length && !progress.textContent.trim()) {
        stop('수강 현황을 불러오지 못했습니다. 다시 시작해 주세요.');
        return;
      }

      const videos = unwatchedVideos();
      if (finished) {
        if (videos.some(({ id }) => id === finished.id)) {
          stop('방금 본 영상이 아직 미수강으로 표시됩니다. 수강 현황을 확인한 뒤 다시 시작하세요.');
          return;
        }
        state.completed += 1;
        delete state.pending;
        write(state);
      }

      if (videos.length) openVideo(videos[0], courseId);
      else scanCourses(courseButtons, index + 1);
    }, '수강 현황을 불러오는 데 시간이 초과됐습니다. 다시 시작해 주세요.');
  }

  function start(finished) {
    toggle.textContent = '연속 재생 중지';
    status.textContent = finished ? '수강 반영 확인 중' : '교육과정 확인 중';

    if (year.value !== state.year) {
      previousYearList = courses.firstChild;
      year.value = state.year;
      if (year.value !== state.year) {
        stop('기존 수강 연도를 선택할 수 없습니다.');
        return;
      }
      year.dispatchEvent(new Event('change', { bubbles: true }));
    }

    waitForContent(courses, () => courses.firstChild !== previousYearList && courses.querySelector('.tdCompleteString'), () => {
      const courseButtons = [...new Set([...courses.querySelectorAll('.tdCompleteString')]
        .map((cell) => cell.parentElement.querySelector('.btn_tblinBtnBlue'))
        .filter((button) => /^\d+$/.test(button?.nextElementSibling?.value ?? '')))];
      const index = finished
        ? courseButtons.findIndex((button) => button.nextElementSibling.value === finished.courseId)
        : 0;

      if (index < 0 || !courseButtons.length) {
        stop('수강할 교육과정을 찾지 못했습니다. 교육과정 목록을 확인하세요.');
        return;
      }
      scanCourses(courseButtons, index, finished);
    }, '교육과정 목록을 찾지 못했습니다. 연도와 로그인 상태를 확인하세요.');
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.data?.type !== 'kuSafetyVideoStatus') return;
    const { token, status: videoStatus } = event.data;
    if (state?.pending?.token !== token) return;

    clearTimeout(videoTimer);
    switch (videoStatus) {
      case 'opened':
        status.textContent = '영상 재생 준비 중';
        break;
      case 'playing':
        status.textContent = `${state.completed + 1}번째 미수강 영상 재생 중`;
        break;
      case 'manual':
        status.textContent = '재생 창에서 영상 재생을 눌러 주세요.';
        break;
      case 'ended':
        status.textContent = '사이트의 수강 기록 저장을 기다리는 중';
        videoTimer = setTimeout(() => {
          stop('수강 기록 저장 후 목록이 갱신되지 않았습니다. 수강 현황을 확인해 주세요.');
        }, 30000);
        break;
      case 'closed':
        stop('영상이 끝나기 전에 재생 창이 닫혀 연속 재생을 중지했습니다.');
        break;
      case 'error':
        stop('영상 파일을 불러오지 못했습니다. 재생 창이나 네트워크 상태를 확인하세요.');
        break;
    }
  });

  toggle.addEventListener('click', () => {
    if (state) {
      stop('연속 재생을 중지했습니다.');
      return;
    }
    state = { year: year.value, completed: 0 };
    write(state);
    start();
  });

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message.type === 'kuSafetyTogglePlayback') toggle.click();
    else if (message.type !== 'kuSafetyPlaybackStatus') return;
    respond({ label: toggle.textContent, status: status.textContent });
  });

  year.addEventListener('change', (event) => {
    if (!event.isTrusted) return;
    previousYearList = courses.firstChild;
    if (state) stop('연도가 변경되어 연속 재생을 중지했습니다.');
  });

  courses.addEventListener('click', (event) => {
    if (event.isTrusted && state && event.target.closest('.btn_tblinBtnBlue')) {
      stop('교육과정이 변경되어 연속 재생을 중지했습니다.');
    }
  }, { capture: true });

  if (state?.pending?.ended && state.pending.courseId &&
      performance.getEntriesByType('navigation')[0]?.type === 'reload') {
    start(state.pending);
  } else {
    stop(state ? '연속 재생이 중단됐습니다. 다시 시작할 수 있습니다.' : '');
  }
})();
