// أدوات المطوّر: فك الحظر، قائمة المحظورين بالأسماء، منح الرصيد، واسترجاع الدخول
module.exports = (io, { SECRET, creatorSockets, permBannedIPs, sessionBannedIPs, getClientIP, findRoomBySocket }) => {
  const names = new Map();   // ip -> اسم اللاعب وقت الحظر
  const devices = new Set(); // أجهزة المطوّر الموثّقة (حتى إعادة تشغيل الخادم)
  const fails = new Map();   // ip -> { n, until }
  const num = v => Math.max(0, Math.min(Math.floor(Number(v)) || 0, 10000000));

  io.on('connection', socket => {
    const ip = getClientIP(socket);
    const isDev = () => creatorSockets.has(socket.id);
    const list = set => [...set].map(x => ({ ip: x, name: names.get(x) || 'غير معروف' }));
    const sendBans = () => socket.emit('creator:bans', { permanent: list(permBannedIPs), session: list(sessionBannedIPs) });

    socket.use(([event, data], next) => {
      if (event === 'creator:auth') {
        const f = fails.get(ip);
        if (f && f.n >= 5 && Date.now() < f.until) return socket.emit('creator:error', 'محاولات كثيرة، انتظر 10 دقائق');
        if (SECRET && data && data.code === SECRET) {
          fails.delete(ip);
          if (typeof data.deviceToken === 'string') devices.add(data.deviceToken);
        } else {
          fails.set(ip, { n: f && Date.now() < f.until ? f.n + 1 : 1, until: Date.now() + 600000 });
        }
      }
      if (event === 'creator:ban' && isDev() && data) {
        const target = io.sockets.sockets.get(data.targetId);
        if (target) {
          const tip = getClientIP(target);
          if (tip === ip) return socket.emit('creator:notice', 'لم يُحظر: هذا اللاعب على نفس شبكتك وستُحظر معه');
          const room = findRoomBySocket(data.targetId);
          const p = room && room.players.find(x => x.id === data.targetId);
          if (p) names.set(tip, p.name);
        }
      }
      next();
    });

    socket.on('creator:resume', data => {
      if (!data || !devices.has(data.deviceToken)) return;
      creatorSockets.add(socket.id);
      socket.emit('creator:ok', { name: 'Alaa Dev' });
    });
    socket.on('creator:bans', () => { if (isDev()) sendBans(); });
    socket.on('creator:pardon', target => { // ip واحد أو '*' للجميع
      if (!isDev()) return;
      for (const set of [permBannedIPs, sessionBannedIPs]) {
        if (target === '*') set.clear(); else set.delete(target);
      }
      sendBans();
    });
    socket.on('creator:grant', (d = {}) => {
      if (!isDev()) return socket.emit('creator:error', 'غير مصرَّح');
      d = d || {};
      socket.emit('creator:granted', { tickets: num(d.tickets), coins: num(d.coins), credits: num(d.credits), premium: !!d.premium });
    });
  });
};
