// Liga o app ao Firebase: entrada com Google, lista de quem tem acesso e dados que funcionam sem internet.
window.Nuvem = (() => {
  const c = typeof firebaseConfig !== 'undefined' ? firebaseConfig : window.FIREBASE_CONFIG || {}, pronto = !!c.projectId && !/COLE_AQUI/.test(JSON.stringify(c));
  if (!pronto) return {pronto};
  firebase.initializeApp(c);
  const auth = firebase.auth(), fs = firebase.firestore();
  if (window.EMULADOR) { auth.useEmulator('http://127.0.0.1:9099', {disableWarnings: true}); fs.useEmulator('127.0.0.1', 8080); }
  // merge: mantém o endereço do emulador, quando houver
  fs.settings({ignoreUndefinedProperties: true, merge: true});
  const guarda = fs.enablePersistence({synchronizeTabs: true}).catch(() => {});
  let tarde = () => {};
  // Sem internet a gravação fica na fila do aparelho e a promessa só termina depois. Por isso o limite de espera.
  const espera = p => {
    let fora = false;
    p.catch(e => { if (fora) tarde(e); });
    return Promise.race([p.then(() => 'ok'), new Promise(r => setTimeout(() => { fora = true; r('fila'); }, navigator.onLine ? 6000 : 300))]);
  };
  const lsk = k => 'mf-sync-' + k;
  const db = {
    doc: p => { const r = fs.doc(p); return {set: v => espera(r.set(v)), update: v => espera(r.update(v)), delete: () => espera(r.delete())}; },
    collection: n => ({onSnapshot: (f, er) => fs.collection(n).onSnapshot(s => {
      let ja = false; try { if (!s.metadata.fromCache) localStorage.setItem(lsk(n), 1); ja = !!localStorage.getItem(lsk(n)); } catch {}
      f({docs: s.docs, metadata: {fromCache: s.metadata.fromCache && !ja}});
    }, er)})
  };
  const chave = u => (u.email || '').toLowerCase();
  return {
    pronto, db,
    aoFalharDepois: f => { tarde = f; },
    aoEntrar: f => guarda.then(() => auth.onAuthStateChanged(f)),
    email: () => auth.currentUser ? chave(auth.currentUser) : '',
    nome: () => (auth.currentUser?.displayName || '').trim().split(/\s+/)[0] || '',
    entrar: () => { const p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({prompt: 'select_account'}); return auth.signInWithPopup(p); },
    // Devolve {admin} de quem tem acesso, ou null. O dono do app (e-mail escrito nas regras) se cadastra sozinho na primeira entrada.
    async acesso() {
      const e = chave(auth.currentUser), r = fs.doc('acesso/' + e);
      let s; try { s = await r.get(); } catch (x) { if (x.code !== 'unavailable') throw x; s = await r.get({source: 'cache'}); }
      if (s.exists) return s.data();
      if (s.metadata.fromCache) throw {code: 'unavailable'};
      const eu = {nome: auth.currentUser.displayName || e, admin: true};
      try { await r.set(eu); return eu; } catch (x) { if (x.code === 'permission-denied') return null; throw x; }
    },
    token: () => auth.currentUser.getIdToken(),
    async sair(forcar) {
      if (!forcar) {
        const ok = await Promise.race([fs.waitForPendingWrites().then(() => true), new Promise(r => setTimeout(() => r(false), 4000))]);
        if (!ok) return false;
      }
      await auth.signOut();
      try { await fs.terminate(); await fs.clearPersistence(); } catch {}
      try { Object.keys(localStorage).filter(k => k.startsWith('mf-')).forEach(k => localStorage.removeItem(k)); } catch {}
      return true;
    }
  };
})();
