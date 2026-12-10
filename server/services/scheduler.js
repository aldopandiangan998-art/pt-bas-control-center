/**
 * server/services/scheduler.js
 * Asia/Jakarta (WIB, UTC+7) daily 23:59:00 auto-lock scheduler + startup/hourly catch-up.
 */
import { getWibDate, getWibTimeParts } from '../timeUtils.js';
import { autoLockOpenJurnals } from './jurnalService.js';

/**
 * Computes milliseconds until next 23:59:00 Asia/Jakarta (UTC+7).
 * Uses fixed UTC+7 offset arithmetic because Indonesia (WIB) has no DST.
 */
export function getMsUntilNext2359Wib(nowDate = new Date()) {
  const { year, month, day } = getWibTimeParts(nowDate);
  // Target 23:59:00 WIB == 16:59:00 UTC of that WIB calendar date
  const targetUtcMs = Date.UTC(Number(year), Number(month) - 1, Number(day), 16, 59, 0, 0);
  let diff = targetUtcMs - nowDate.getTime();
  if (diff <= 0) {
    diff += 24 * 60 * 60 * 1000;
  }
  return diff;
}

export function startAutoLockScheduler(db, { logger = console } = {}) {
  let dailyTimer = null;
  let hourlyInterval = null;
  let stopped = false;

  const runCatchUp = (label) => {
    try {
      const todayWib = getWibDate();
      // Catch up any OPEN jurnal strictly prior to today (inclusive = false)
      const res = autoLockOpenJurnals(db, todayWib, false);
      if (res.lockedCount > 0) {
        logger.log(`[SCHEDULER:${label}] Catch-up locked ${res.lockedCount} stale OPEN jurnals (< ${todayWib})`);
      }
      return res;
    } catch (err) {
      logger.error(`[SCHEDULER:${label}] Catch-up error:`, err.message);
      return null;
    }
  };

  const runMidnightLock = () => {
    try {
      const todayWib = getWibDate();
      const res = autoLockOpenJurnals(db, todayWib, true);
      logger.log(`[SCHEDULER:23:59_WIB] Auto-locked ${res.lockedCount} OPEN jurnals (<= ${todayWib})`);
      return res;
    } catch (err) {
      logger.error('[SCHEDULER:23:59_WIB] Auto-lock error:', err.message);
      return null;
    }
  };

  const scheduleNextDaily = () => {
    if (stopped) return;
    const ms = getMsUntilNext2359Wib(new Date());
    dailyTimer = setTimeout(() => {
      runMidnightLock();
      // Wait 2 seconds to ensure date tick has passed 23:59:00 before scheduling tomorrow
      setTimeout(scheduleNextDaily, 2000);
    }, ms);
    if (typeof dailyTimer.unref === 'function') dailyTimer.unref();
  };

  // Run immediate catch-up on server startup + hourly catch-up safeguard
  runCatchUp('STARTUP');
  hourlyInterval = setInterval(() => runCatchUp('HOURLY'), 60 * 60 * 1000);
  if (typeof hourlyInterval.unref === 'function') hourlyInterval.unref();
  scheduleNextDaily();

  return {
    runCatchUp: () => runCatchUp('MANUAL'),
    runMidnightLock,
    stop() {
      stopped = true;
      if (dailyTimer) clearTimeout(dailyTimer);
      if (hourlyInterval) clearInterval(hourlyInterval);
    },
  };
}
