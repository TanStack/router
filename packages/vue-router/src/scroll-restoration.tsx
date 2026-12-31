import * as Vue from 'vue'
import { getScrollRestorationScriptForRouter } from '@tanstack/router-core/scroll-restoration-script'
import { useRouter } from './useRouter'
import { renderScriptOnce } from './ScriptOnce'

/** Only for the server. It leaves nothing in the document for the browser. */
export function ScrollRestoration() {
  const router = useRouter()
  const script = getScrollRestorationScriptForRouter(router)
  return script
    ? renderScriptOnce(router, script)
    : Vue.createStaticVNode('', 0)
}
