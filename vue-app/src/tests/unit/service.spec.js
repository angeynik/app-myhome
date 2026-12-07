// src/tests/unit/service.spec.js
// Демо-период и ТО: настоящие модули service и popup + App.vue с настоящим PopupMenu.

jest.mock('@/store/modules/logger', () => ({
  info: jest.fn(), dev: jest.fn(), warn: jest.fn(), error: jest.fn(),
}));

import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createStore } from 'vuex';
import App from '@/App.vue';
import service, { addMonth } from '@/store/modules/service';
import popup from '@/store/modules/popup';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2027-01-10T09:00:00Z');
const URL_TO = 'https://a78.by/';
let wrapper;
let memory;

function setup() {
  const store = createStore({
    state: { token: 't' },
    mutations: { SET_TOKEN(state, t) { state.token = t; } },
    getters: { isAuthenticated: (s) => !!s.token, dID: () => 'igumen', user: () => 'ivan' },
    actions: { initializeSetpointsManager: () => {} },
    modules: {
      service,
      popup,
      config: { namespaced: true, actions: { initialize: () => {} } },
      dropdown: {
        namespaced: true,
        getters: { isVisible: () => false, menuItems: () => [], anchorEl: () => null },
        actions: { hide: () => {} },
      },
    },
  });
  wrapper = mount(App, {
    attachTo: document.body,
    global: {
      plugins: [store],
      mocks: { $store: store },
      stubs: { 'router-view': { template: '<button id="any" @click.stop>x</button>' }, NotificationPopup: true, MenuDropdown: true, SensorIconSprite: true },
    },
  });
  const login = async (info) => { store.commit('service/SET', { now: Date.now(), ...info }); await nextTick(); await nextTick(); };
  const click = (sel) => wrapper.find(sel).trigger('click');
  return { store, login, click, visible: () => store.getters['popup/popupIsVisible'], text: () => store.getters['popup/popupMessage'] };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  memory = {};
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation((k) => memory[k] ?? null);
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation((k, v) => { memory[k] = String(v); });
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => memory[k] ?? null, setItem: (k, v) => { memory[k] = String(v); }, removeItem: (k) => { delete memory[k]; } },
  });
});
afterEach(() => {
  wrapper?.unmount();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('демо-период', () => {
  test('закончился — попап при каждом нажатии; кнопка попапа его закрывает', async () => {
    const t = setup();
    await t.login({ demo: { endsAt: Date.parse('2026-12-31T00:00:00+03:00') } });
    expect(t.visible()).toBe(false); // сам по себе не появляется
    for (let i = 0; i < 2; i++) {
      await t.click('#any');
      expect(t.text()).toBe('Период демо-версии закончился 31.12.2026.');
      await t.click('button.popup-ok-button');
      expect(t.visible()).toBe(false);
    }
  });

  test('ещё идёт — попапа нет; закончился при открытой странице — есть', async () => {
    const t = setup();
    await t.login({ demo: { endsAt: NOW + DAY } });
    await t.click('#any');
    expect(t.visible()).toBe(false);
    jest.setSystemTime(NOW + DAY);
    await t.click('#any');
    expect(t.visible()).toBe(true);
  });

  test('срок — по часам сервера, а не устройства', async () => {
    const t = setup();
    await t.login({ now: NOW + 2 * DAY, demo: { endsAt: NOW + DAY } });
    await t.click('#any');
    expect(t.visible()).toBe(true);
  });

  test('демо выключено, старый сервер без service, выход — попапа нет', async () => {
    const t = setup();
    await t.login({ demo: null });
    await t.click('#any');
    t.store.commit('service/SET', undefined);
    await t.click('#any');
    await t.login({ demo: { endsAt: NOW - DAY } });
    t.store.commit('SET_TOKEN', '');
    await t.click('#any');
    expect(t.visible()).toBe(false);
  });
});

describe('техническое обслуживание', () => {
  const due = { maintenance: { dueAt: NOW - DAY, url: URL_TO } };

  test('попап со ссылкой, сам не закрывается; после закрытия — снова через месяц', async () => {
    const t = setup();
    await t.login(due);
    expect(t.text()).toContain('техническое обслуживание');
    const link = wrapper.find('a.popup-link');
    expect(link.attributes()).toMatchObject({ href: URL_TO, target: '_blank', rel: 'noopener noreferrer' });
    jest.advanceTimersByTime(60000);
    expect(t.visible()).toBe(true);

    await t.click('button.popup-ok-button');
    await t.login(due); // повторный вход
    expect(t.visible()).toBe(false);

    jest.setSystemTime(addMonth(Date.now()) - 1000);
    await t.login(due);
    expect(t.visible()).toBe(false);
    jest.setSystemTime(Date.now() + 2000);
    await t.login(due);
    expect(t.visible()).toBe(true);
  });

  test('отметка переживает перезагрузку страницы; новая дата ТО — новое напоминание', async () => {
    let t = setup();
    await t.login(due);
    await t.click('button.popup-ok-button');
    wrapper.unmount();
    t = setup();
    await t.login(due);
    expect(t.visible()).toBe(false);
    await t.login({ maintenance: { dueAt: NOW, url: URL_TO } });
    expect(t.visible()).toBe(true);
  });

  test('не перебивает другой попап, а если перебили его — показывается снова', async () => {
    const t = setup();
    t.store.dispatch('popup/show', { message: 'Ошибка', duration: 3000 });
    await t.login(due);
    expect(t.text()).toBe('Ошибка');
    jest.advanceTimersByTime(3000);
    await nextTick();
    expect(t.text()).toContain('обслуживание');
    t.store.dispatch('popup/show', { message: 'Другое', duration: 1000 });
    await nextTick();
    jest.advanceTimersByTime(1000);
    await nextTick();
    expect(t.text()).toContain('обслуживание');
  });

  test('дата наступила при открытой странице', async () => {
    const t = setup();
    await t.login({ maintenance: { dueAt: NOW + 30 * 60 * 1000, url: null } });
    expect(t.visible()).toBe(false);
    jest.advanceTimersByTime(60 * 60 * 1000);
    await nextTick();
    expect(t.visible()).toBe(true);
    expect(wrapper.find('a.popup-link').exists()).toBe(false); // ссылка не задана
  });

  test('опасная ссылка не показывается', async () => {
    const t = setup();
    await t.login({ maintenance: { dueAt: NOW, url: 'javascript:alert(1)' } });
    expect(t.visible()).toBe(true);
    expect(wrapper.find('a.popup-link').exists()).toBe(false);
  });
});

test('addMonth: 31 января → 28 февраля', () => {
  expect(addMonth(Date.parse('2027-01-31T10:00:00Z'))).toBe(Date.parse('2027-02-28T10:00:00Z'));
  expect(addMonth(Date.parse('2027-12-15T10:00:00Z'))).toBe(Date.parse('2028-01-15T10:00:00Z'));
});
