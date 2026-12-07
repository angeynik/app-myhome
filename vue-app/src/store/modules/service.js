// store/modules/service.js
// Демонстрационный период и техническое обслуживание. Данные приходят в loginSuccess:
//   service: { now, demo: { endsAt } | null, maintenance: { dueAt, url } | null } — время в мс.
// Демо закончилось  → информационный попап при каждом нажатии (действие не блокируется).
// Наступила дата ТО → попап со ссылкой раз в месяц; отметка — в localStorage, когда пользователь его закрыл.
// Время считаем по часам сервера (clockOffset): часы устройства могут быть неверны.

import logger from './logger';

export const MAINTENANCE_POPUP = 'maintenance';
const DEMO_POPUP_DURATION = 5000;

const formatDate = (ms) => new Date(ms).toLocaleDateString('ru-RU', {
  timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric',
});

// Та же дата следующего месяца; нет такой (31 января) — последний день месяца
export function addMonth(ms) {
  const d = new Date(ms);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.getTime();
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

const ackKey = (rootGetters) => `maintenanceShown:${rootGetters.dID}:${rootGetters.user}`;

function readAck(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

export default {
  namespaced: true,

  state: () => ({
    demo: null,
    maintenance: null,
    clockOffset: 0,
    ack: null, // { key, dueAt, shownAt } — на случай недоступного localStorage
  }),

  mutations: {
    SET(state, info) {
      const now = Number(info?.now);
      const endsAt = info?.demo?.endsAt;
      const dueAt = info?.maintenance?.dueAt;
      state.clockOffset = Number.isFinite(now) && now > 0 ? now - Date.now() : 0;
      state.demo = Number.isFinite(endsAt) ? { endsAt } : null;
      state.maintenance = Number.isFinite(dueAt) ? { dueAt, url: safeUrl(info.maintenance.url) } : null;
    },
    SET_ACK(state, ack) { state.ack = ack; },
    RESET(state) {
      state.demo = null;
      state.maintenance = null;
      state.clockOffset = 0;
    },
  },

  actions: {
    // Любое нажатие вошедшего пользователя (App.vue)
    handleClick({ state, rootGetters, dispatch }) {
      if (!rootGetters.isAuthenticated || !state.demo) return;
      if (Date.now() + state.clockOffset < state.demo.endsAt) return;
      dispatch('popup/show', {
        message: `Период демо-версии закончился ${formatDate(state.demo.endsAt)}.`,
        type: 'info',
        duration: DEMO_POPUP_DURATION,
      }, { root: true });
    },

    // Показать напоминание о ТО, если пора. Другой попап на экране — подождём, пока он закроется (App.vue).
    checkMaintenance({ state, rootGetters, dispatch }) {
      if (!rootGetters.isAuthenticated || !state.maintenance || rootGetters['popup/popupIsVisible']) return;
      const { dueAt, url } = state.maintenance;
      const now = Date.now() + state.clockOffset;
      if (now < dueAt) return;

      const key = ackKey(rootGetters);
      const ack = state.ack?.key === key ? state.ack : readAck(key);
      // Новая дата ТО — новый отсчёт
      if (ack?.dueAt === dueAt && now < addMonth(ack.shownAt)) return;

      dispatch('popup/show', {
        key: MAINTENANCE_POPUP,
        message: `Требуется техническое обслуживание системы (срок — ${formatDate(dueAt)}).`,
        type: 'info',
        duration: 0, // закрывает только пользователь
        link: url ? { url, label: 'Перейти на сайт' } : null,
      }, { root: true });
    },

    // Пользователь закрыл напоминание — следующее через месяц
    ackMaintenance({ state, commit, rootGetters }) {
      if (!state.maintenance) return;
      const key = ackKey(rootGetters);
      const ack = { dueAt: state.maintenance.dueAt, shownAt: Date.now() + state.clockOffset };
      commit('SET_ACK', { key, ...ack });
      try {
        localStorage.setItem(key, JSON.stringify(ack));
      } catch (e) {
        logger.warn('[service] не удалось сохранить отметку о ТО:', e.message);
      }
    },
  },

  getters: {
    maintenance: (state) => state.maintenance,
  },
};
