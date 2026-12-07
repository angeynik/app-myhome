<!-- App.vue -->
<template>
  <div id="app">
    <!-- Спрайт иконок датчиков: монтируется один раз, на него ссылаются <SensorIcon> -->
    <SensorIconSprite />

    <router-view />

    <!-- Popup: состояние и таймер автозакрытия — в store/modules/popup.js -->
    <PopupMenu
      :visiblePopup="popupIsVisible"
      :message="popupMessage"
      :type="popupType"
      :link="popupLink"
      @close="closePopup"
    />

    <!-- Уведомления по условиям: непрочитанные — по одному, свежие первыми -->
    <NotificationPopup v-if="isAuthenticated" />

    <!-- Dropdown: рендерится поверх через Teleport -->
    <MenuDropdown
      :visibleDropdown="dropdownIsVisible"
      :items="dropdownMenuItems"
      :anchor-element="dropdownAnchorEl"
      @close="hideDropdown"
      @select="onDropdownSelect"
    />
  </div>
</template>

<script>
import logger from './store/modules/logger.js';
import { mapGetters, mapActions } from 'vuex';
import PopupMenu from '@/components/PopupMenu.vue';
import MenuDropdown from '@/components/MenuDropdown.vue';
import SensorIconSprite from '@/components/SensorIconSprite.vue';
import NotificationPopup from '@/components/NotificationPopup.vue';
import { MAINTENANCE_POPUP } from '@/store/modules/service.js';

const MAINTENANCE_CHECK_MS = 60 * 60 * 1000;

export default {
  name: 'App',
  components: { PopupMenu, MenuDropdown, SensorIconSprite, NotificationPopup },

  computed: {
    ...mapGetters({
      isAuthenticated: 'isAuthenticated',
      popupIsVisible: 'popup/popupIsVisible',
      popupMessage: 'popup/popupMessage',
      popupType: 'popup/popupType',
      popupLink: 'popup/popupLink',
      popupKey: 'popup/popupKey',
      maintenance: 'service/maintenance',
      dropdownIsVisible: 'dropdown/isVisible',
      dropdownMenuItems: 'dropdown/menuItems',
      dropdownAnchorEl: 'dropdown/anchorEl',
    }),
  },

  watch: {
    // Срабатывает и при старте (сессия восстановлена в main.js), и при входе
    // без перезагрузки страницы. Раньше инициализация была только в mounted(),
    // а менеджер уставок (setpointsManager) не создавался нигде.
    isAuthenticated: {
      immediate: true,
      handler(value) {
        if (value) this.initSession();
      },
    },
    // Напоминание о ТО: после входа и когда освободился попап
    maintenance() { this.checkMaintenance(); },
    popupIsVisible(visible) { if (!visible) this.checkMaintenance(); },
  },

  mounted() {
    // capture: нажатие учитывается, даже если компонент остановит всплытие
    document.addEventListener('click', this.onAnyClick, true);
    // Панель может быть открыта неделями: дата ТО наступает без повторного входа
    this.maintenanceTimer = setInterval(this.checkMaintenance, MAINTENANCE_CHECK_MS);
  },

  beforeUnmount() {
    document.removeEventListener('click', this.onAnyClick, true);
    clearInterval(this.maintenanceTimer);
  },

  methods: {
    ...mapActions('popup', { hidePopup: 'hide' }),
    ...mapActions('dropdown', { hideDropdown: 'hide' }),
    ...mapActions('service', ['handleClick', 'checkMaintenance', 'ackMaintenance']),

    // Окончание демо — при каждом нажатии, кроме кнопок самого попапа (иначе его не закрыть)
    onAnyClick(event) {
      if (event.target.closest?.('.popup-overlay:not(.notification-popup)')) return;
      this.handleClick();
    },

    closePopup() {
      if (this.popupKey === MAINTENANCE_POPUP) this.ackMaintenance();
      this.hidePopup();
    },

    async initSession() {
      try {
        await this.$store.dispatch('initializeSetpointsManager');
        await this.$store.dispatch('config/initialize');
      } catch (error) {
        logger.error('[App] initSession – ошибка инициализации:', error);
        this.$store.dispatch('popup/show', {
          message: 'Не удалось загрузить конфигурацию. Часть функций недоступна.',
          type: 'warning',
          duration: 5000,
        });
      }
    },

    async onDropdownSelect(item) {
      logger.info('[App] onDropdownSelect:', item.action);
      this.hideDropdown();

      // Режим устройства: deviceMode:auto | deviceMode:mobile | deviceMode:desktop
      // if (typeof item.action === 'string' && item.action.startsWith('deviceMode:')) {
      //   await this.$store.dispatch('config/setDeviceMode', item.action.split(':')[1]);
      //   return;
      // }

      switch (item.action) {
        case 'profile':
          this.$router.push('/profile');
          break;
        case 'scenarios':
          this.$router.push('/scenarios');
          break;
        case 'settings':
          // Переход на новую страницу настроек (изменение темы и режима устройства)
          this.$router.push('/preferences'); 
          break;
        case 'logout':
          await this.$store.dispatch('auth/logout');
          this.$router.push('/login');
          break;
        default:
          logger.warn('[App] неизвестный action меню:', item.action);
      }
    },
  },
};
</script>
