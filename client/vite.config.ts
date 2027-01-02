import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), {
    name: 'public-page-previews',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      if (this.environment.config.mode === 'desktop') return
      const home = bundle['index.html']
      if (home?.type !== 'asset') return
      const pages = [
        ['doctors', 'Doctors in Karachi', 'Compare fees and find a doctor with an available appointment.'],
        ['hospitals', 'Karachi hospitals and clinics', 'Explore participating facilities and check their doctors and locations.'],
        ['plans', 'Subscription plans', 'Compare Bronze, Silver and Gold discounts and plan durations.'],
        ['about', 'About SehatSlot', 'Meet the team making appointment booking simpler in Karachi.'],
        ['contact', 'Contact SehatSlot', 'Get help with bookings, payment verification and appointment tokens.'],
        ['refund-policy', 'Refund policy', 'Check eligibility and processing times for appointment refunds.'],
        ['privacy-policy', 'Privacy policy', 'Learn how SehatSlot handles account, location, appointment and payment information and how to make a privacy request.'],
      ]
      for (const [path, title, description] of pages) {
        const source = String(home.source)
          .replace('<meta property="og:url" content="https://sehatslot.vercel.app/"', '<meta property="og:url" content="https://sehatslot.vercel.app/' + path + '"')
          .replace(/<title>.*?<\/title>/, '<title>' + title + ' | SehatSlot</title>')
          .replace('SehatSlot | Find a doctor in Karachi', title + ' | SehatSlot')
          .replace(/(<meta (?:property="og:description"|name="description") content=")[^"]+/, '$1' + description)
          .replace('Compare consultation fees, check available times and book your visit online.', description)
        this.emitFile({type:'asset',fileName:path+'.html',source})
      }
    },
  }],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000',
    },
  },
})
