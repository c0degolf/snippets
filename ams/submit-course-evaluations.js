/*
 * 고려대 학사 > 수강소감제출 화면을 열고, 브라우저 개발자 도구의 Console에서
 * 이 파일의 전체 내용을 실행하세요. 입력창에서 3은 한 과목 미리보기,
 * 3 제출은 모든 작성 항목 일괄 제출입니다. 3 대신 1~5를 입력할 수 있습니다.
 */
(async () => {
  "use strict";

  if (location.origin !== "https://ams.korea.ac.kr") {
    console.error("고려대 학사 사이트의 수강소감제출 화면에서 실행하세요.");
    return;
  }

  const running = Symbol.for("korea-course-evaluation-running");
  if (window[running]) {
    console.warn("수강소감 자동화가 이미 실행 중입니다.");
    return;
  }
  window[running] = true;

  const appId = "contents/sch/sles/slesst/slesst0400";
  const surveyAppId = `${appId}_pop01`;
  const gridId = "grd_cevalOprtTrgetDtls";
  const dialogSelector = '[role="dialog"][aria-label="수강소감"]';
  const visible = element =>
    element?.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === "visible";
  const text = element => element?.textContent.replace(/\s+/g, " ").trim() ?? "";
  const compact = value => value.replace(/\s+/g, "");
  const disabled = element =>
    element.closest('.cl-disabled, [disabled], [aria-disabled="true"]');
  const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

  async function waitFor(read, error, timeout = 18000) {
    const deadline = performance.now() + timeout;
    while (true) {
      const value = read();
      if (value) return value;
      if (performance.now() >= deadline) throw new Error(error);
      await pause(100);
    }
  }

  function keepFrameUpdatesRunning() {
    const requestFrame = window.requestAnimationFrame;
    const cancelFrame = window.cancelAnimationFrame;
    const pending = new Map();
    let fallbackTimer;

    function flushPendingFrames() {
      fallbackTimer = undefined;
      const timestamp = performance.now();
      for (const id of [...pending.keys()]) {
        const callback = pending.get(id);
        if (!callback) continue;
        pending.delete(id);
        cancelFrame.call(window, id);
        try {
          callback(timestamp);
        } catch (error) {
          window.reportError(error);
        }
      }
    }

    // 학사 화면의 그리드와 설문은 화면 갱신을 애니메이션 프레임에 예약합니다.
    // 백그라운드에서 프레임이 멈추면 아직 실행되지 않은 갱신을 타이머에서 처리합니다.
    window.requestAnimationFrame = callback => {
      const id = requestFrame.call(window, timestamp => {
        if (pending.delete(id)) callback(timestamp);
      });
      pending.set(id, callback);
      fallbackTimer ??= setTimeout(flushPendingFrames, 100);
      return id;
    };
    window.cancelAnimationFrame = id => {
      pending.delete(id);
      cancelFrame.call(window, id);
    };

    return () => {
      clearTimeout(fallbackTimer);
      window.requestAnimationFrame = requestFrame;
      window.cancelAnimationFrame = cancelFrame;
    };
  }

  function getGrid() {
    return [...document.querySelectorAll('[role="grid"]:has([data-target="rspnsHistExstYn"])')]
      .find(visible);
  }

  function getRows() {
    const grid = getGrid();
    if (!grid) return [];
    return [...grid.querySelectorAll('[role="row"][data-rowindex]')]
      .filter(row => row.querySelector('[role="gridcell"][data-cellindex="4"]'))
      .map(row => {
        const cell = index => row.querySelector(`[role="gridcell"][data-cellindex="${index}"]`);
        const semester = text(cell(1));
        const course = text(cell(2));
        const professor = text(cell(3));
        const button = cell(4).querySelector('[role="button"]');
        return {
          row, course, professor, button,
          key: JSON.stringify([semester, course, professor]),
          status: text(button ?? cell(4)),
          index: Number(row.dataset.rowindex)
        };
      });
  }

  function getDialog() {
    return [...document.querySelectorAll(dialogSelector)].find(visible);
  }

  function getAppInstances(id) {
    return window.cpr?.core.Platform.INSTANCE.lookup(id)?.getInstances() ?? [];
  }

  function matchesCourse(dialog, {course, professor}) {
    const title = compact(`${course}|${professor}`);
    return [...dialog.querySelectorAll("h3.cl-output")]
      .some(heading => compact(text(heading)) === title);
  }

  async function openCourse({key, course}) {
    const entry = await waitFor(
      () => getRows().find(row => row.key === key),
      `${course} 행을 찾지 못했습니다.`
    );
    if (entry.status !== "작성" || !entry.button || disabled(entry.button)) {
      throw new Error(`${course}의 작성 버튼을 사용할 수 없습니다.`);
    }
    const controls = getAppInstances(appId).map(app => app.lookup(gridId)).filter(Boolean);
    if (controls.length !== 1) {
      throw new Error("수강소감 과목 목록을 하나로 확인할 수 없습니다.");
    }
    controls[0].selectRows(entry.index);

    const button = await waitFor(() => {
      const current = getRows().find(row => row.key === key);
      if (current?.row.getAttribute("aria-selected") === "true" &&
          current.button?.getAttribute("data-widget") === "true" &&
          current.status === "작성" && !disabled(current.button)) {
        return current.button;
      }
    }, `${course}의 작성 버튼을 선택하지 못했습니다.`);
    const browserAlert = window.alert;
    let notice = "";
    try {
      window.alert = message => {
        notice = String(message);
        console.info(`${course} 작성 알림 · ${notice}`);
      };
      button.click();

      const dialog = await waitFor(() => {
        const opened = getDialog();
        return opened && matchesCourse(opened, entry) && opened;
      }, `${course} 설문이 열렸는지 확인하지 못했습니다.`);
      const count = await waitForQuestionCount(dialog);
      return {dialog, count};
    } catch (error) {
      if (notice) throw new Error(`${error.message} 작성 알림 · ${notice}`);
      throw error;
    } finally {
      window.alert = browserAlert;
    }
  }

  function getGroups(dialog) {
    return [...dialog.querySelectorAll('[role="radiogroup"]')].filter(visible);
  }

  function submitButton(dialog) {
    return [...dialog.querySelectorAll('.btn_confirm[role="button"]')]
      .find(button => visible(button) && text(button) === "제출" && !disabled(button));
  }

  function waitForQuestionCount(dialog) {
    let previousCount = 0;
    let since = performance.now();

    return waitFor(() => {
      const current = getGroups(dialog).length;
      if (current !== previousCount) {
        previousCount = current;
        since = performance.now();
      }
      return current > 0 && performance.now() - since >= 500 && current;
    }, "객관식 문항을 불러오지 못했습니다.");
  }

  async function fill(dialog, score, count) {
    const radio = group => group?.querySelector(`[role="radio"][data-value="${score}"]`);
    const options = getGroups(dialog).map(radio);
    if (options.length !== count || options.some(option => !visible(option) || disabled(option))) {
      throw new Error(`객관식 문항 중 ${score}번을 선택할 수 없는 항목이 있습니다.`);
    }

    for (const option of options) {
      if (!option.isConnected) throw new Error("설문 문항이 바뀌었습니다.");
      if (option.getAttribute("aria-checked") !== "true") option.click();
    }

    await waitFor(() => {
      const groups = getGroups(dialog);
      return groups.length === count &&
        groups.every(group => radio(group)?.getAttribute("aria-checked") === "true");
    }, "모든 문항의 선택을 확인하지 못했습니다.", 12000);
  }

  async function submit(dialog, entry) {
    const button = submitButton(dialog);
    if (!button || !matchesCourse(dialog, entry)) {
      throw new Error("제출 버튼과 과목을 확인하지 못했습니다.");
    }

    const browserConfirm = window.confirm;
    const browserAlert = window.alert;
    const normalized = message => compact(String(message)).replace(/[.!?。！？]+$/u, "");
    const [survey] = getAppInstances(surveyAppId);
    const locale = survey?._comUt?.Locale;
    const knownConfirm = locale?.getMsg(survey, "P000000-0002");
    const knownSuccess = locale?.getMsg(survey, "P000000-0001");
    let cancelled = false;
    let unexpectedAlert = "";

    // commonSave의 저장 확인은 클릭 중에 표시되고, 저장 완료 알림은 응답 뒤에 표시됩니다.
    try {
      window.alert = function (message) {
        if ((knownSuccess && message === knownSuccess) ||
            /^(?:P000000-0001|(?:저장|제출)이?(?:완료)?되었습니다)$/u.test(normalized(message))) {
          return;
        }
        unexpectedAlert = String(message);
        return browserAlert.call(window, message);
      };

      try {
        window.confirm = function (message) {
          if ((knownConfirm && message === knownConfirm) ||
              /^(?:P000000-0002|(?:저장|제출)(?:(?:을)?하시겠습니까|할까요))$/u.test(normalized(message))) {
            return true;
          }
          const answer = browserConfirm.call(window, message);
          cancelled ||= !answer;
          return answer;
        };
        button.click();
      } finally {
        window.confirm = browserConfirm;
      }

      if (cancelled) throw new Error("제출 확인이 취소되었습니다.");
      await waitFor(() => {
        if (unexpectedAlert) throw new Error(`학교 페이지 알림 ${unexpectedAlert}`);
        if (getDialog()) return false;
        const status = getRows().find(row => row.key === entry.key)?.status;
        return status === "수정" || status === "입력완료";
      }, "목록에서 제출 완료 상태를 확인하지 못했습니다.", 25000);
    } finally {
      window.alert = browserAlert;
    }
  }

  let submitted = 0;
  let activeCourse = "";
  let restoreFrameUpdates;
  try {
    const grid = getGrid();
    if (!grid) throw new Error("수강소감제출 과목 목록을 먼저 여세요.");

    const rows = getRows();
    const pending = rows.filter(row => row.status === "작성" && row.button && !disabled(row.button));
    if (!pending.length) {
      console.info("작성할 과목이 없습니다.");
      return;
    }

    const value = window.prompt(
      `작성 가능한 과목 ${pending.length}개\n` +
      "3을 입력하면 첫 과목에 3번을 선택하고 미리 봅니다.\n" +
      "3 제출을 입력하면 모든 작성 과목에 3번을 선택하고 제출합니다.\n" +
      "3 대신 1~5를 입력할 수 있습니다.",
      "3"
    );
    if (value === null) return;

    const choice = value.trim().match(/^([1-5])(?:\s+(제출))?$/u);
    if (!choice) throw new Error("3 또는 3 제출 형식으로 입력하세요.");
    const score = choice[1];
    const submitAll = Boolean(choice[2]);
    if (submitAll && Number(grid.getAttribute("aria-rowcount")) > rows.length + 1) {
      throw new Error("목록의 과목이 일부만 표시됩니다. 전체 과목을 표시한 뒤 다시 실행하세요.");
    }
    if (new Set(rows.map(row => row.key)).size !== rows.length) {
      throw new Error("학기·과목·담당교수가 동일한 행이 있어 과목을 구분하지 못했습니다.");
    }

    let dialog = getDialog();
    if (dialog) {
      const opened = pending.find(row =>
        row.row.getAttribute("aria-selected") === "true" && matchesCourse(dialog, row));
      if (!opened) throw new Error("현재 설문을 닫고 다시 실행하세요.");
      pending.splice(pending.indexOf(opened), 1);
      pending.unshift(opened);
    }

    restoreFrameUpdates = keepFrameUpdatesRunning();
    for (const entry of pending) {
      activeCourse = entry.course;
      let count;
      if (dialog) {
        count = await waitForQuestionCount(dialog);
      } else {
        ({dialog, count} = await openCourse(entry));
      }
      if (!submitButton(dialog)) throw new Error("작성할 수 있는 설문 창이 아닙니다.");

      await fill(dialog, score, count);
      if (!submitAll) {
        console.info(`미리보기 · ${entry.course} · 객관식 ${count}문항에 ${score}번을 선택했습니다.`);
        return;
      }

      await submit(dialog, entry);
      submitted++;
      console.info(`[${submitted}/${pending.length}] ${entry.course} 제출 완료 (${count}문항)`);
      dialog = null;
    }
    console.info(`수강소감 ${submitted}개 제출 완료`);
  } catch (error) {
    const details = activeCourse ? `${activeCourse} · ` : "";
    console.error(`수강소감 자동화 중지 · 제출 완료 ${submitted}개 · ${details}${error.message}`);
  } finally {
    restoreFrameUpdates?.();
    delete window[running];
  }
})();
