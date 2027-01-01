self.$_TSR = {
  h() {
    // Streamed values are inline scripts. All of them have run once the
    // document is parsed.
    if (document.readyState === 'loading') {
      addEventListener('DOMContentLoaded', () => this.h(), { once: true })
    } else {
      delete self.$_TSR
      delete self.$R['tsr']
    }
  },
  p(script) {
    !this.initialized ? this.buffer.push(script) : script()
  },
  buffer: [],
}
