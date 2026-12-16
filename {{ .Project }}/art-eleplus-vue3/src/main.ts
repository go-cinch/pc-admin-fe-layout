import './utils/ui/iconify-loader'
import App from './App.vue'
import { clearLegacyLoginCredentials } from './utils/login-account-history'
import { createApp } from 'vue'
import { initStore } from './store' // Store
import { initRouter } from './router' // Router
import language from './locales' // 国际化
import { ensureI18nCatalog } from './locales/catalog'
import '@styles/core/tailwind.css' // tailwind
import '@styles/index.scss' // 样式
import './directives/skeleton.css' // 骨架屏样式
import '@utils/sys/console.ts' // 控制台输出内容
import { setupGlobDirectives } from './directives'
import { setupErrorHandle } from './utils/sys/error-handle'
import { initAutoHideScrollbars } from './utils/ui/scrollbar'

document.addEventListener('touchstart', function () {}, { passive: false })
initAutoHideScrollbars()

clearLegacyLoginCredentials()

const app = createApp(App)
initStore(app)
initRouter(app)
setupGlobDirectives(app)
setupErrorHandle(app)

app.use(language)
void ensureI18nCatalog()
app.mount('#app')
