// Kill-switch untuk service worker lama di /cloudview/sw.js (sisa
// deployment lama, bukan bagian aplikasi sekarang). SW lama itu
// mengontrol halaman /cloudview/ dan memblokir SW stream Telegram.
// Begitu browser mengambil update script ini, registrasi lama
// di-unregister dan halaman dimuat ulang tanpa controller lama.
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    await Promise.all(clients.map((client) => client.navigate(client.url).catch(() => void 0)));
  })());
});
