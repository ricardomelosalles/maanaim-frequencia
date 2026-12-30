// Maanaim | Frequência: envia a lista de ausentes por e-mail.
// Cole no Google Apps Script (script.google.com) com o seu Gmail pessoal.
// Não tem senha nem chave. Só envia quando quem pede tem acesso ao app,
// e só para os endereços cadastrados em Configurações.

var BANCO = 'https://firestore.googleapis.com/v1/projects/maanaim-frequencia/databases/(default)/documents/';

function doPost(e) {
  var r;
  try {
    r = enviar(JSON.parse(e.postData.contents));
  } catch (x) {
    r = {ok: false, erro: x.codigo || 'falha', detalhe: x.codigo ? '' : String(x.message || x).slice(0, 200)};
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput('Envio do Maanaim no ar.');
}

// Rode esta função uma vez no editor para dar a permissão ao Gmail.
function autorizar() {
  MailApp.getRemainingDailyQuota();
  UrlFetchApp.fetch('https://firestore.googleapis.com/', {muteHttpExceptions: true});
  Logger.log('Tudo certo. Agora implante o script.');
}

function erro(codigo) { var x = new Error(codigo); x.codigo = codigo; return x; }

// Lê o banco com a identidade de quem pediu: as regras do Firebase decidem se pode.
function ler(caminho, token) {
  var r = UrlFetchApp.fetch(BANCO + caminho, {headers: {Authorization: 'Bearer ' + token}, muteHttpExceptions: true});
  var c = r.getResponseCode();
  if (c === 200) return JSON.parse(r.getContentText());
  if (c === 404) return null;
  if (c === 401 || c === 403) throw erro('sem_acesso');
  throw erro('banco');
}

function textos(campo) {
  return ((campo && campo.arrayValue && campo.arrayValue.values) || []).map(function (v) { return v.stringValue; });
}

function enviar(p) {
  if (!p || typeof p.token !== 'string' || !p.token) throw erro('sem_acesso');
  var cfg = ler('config/email', p.token);
  var para = cfg ? textos(cfg.fields.lista) : [];
  if (!para.length) throw erro('sem_email');
  if (MailApp.getRemainingDailyQuota() < para.length) throw erro('limite');

  if (p.teste === true) {
    mandar(para, 'Teste do controle de frequência', 'Teste do envio direto',
      ['Este é um teste. A lista de ausentes de cada culto vai chegar neste endereço.'], null);
    return {ok: true, para: para.length};
  }

  if (!/^\d{4}-\d\d-\d\d$/.test(p.data)) throw erro('sem_registro');
  var culto = ler('services/' + p.data, p.token);
  if (!culto) throw erro('sem_registro');
  var total = textos(culto.fields.roster).length, faltou = textos(culto.fields.absent), nomes = {}, pag = '';
  do {
    var l = ler('members?pageSize=300&mask.fieldPaths=name' + (pag ? '&pageToken=' + encodeURIComponent(pag) : ''), p.token) || {};
    (l.documents || []).forEach(function (d) {
      nomes[d.name.split('/').pop()] = d.fields && d.fields.name ? d.fields.name.stringValue : '';
    });
    pag = l.nextPageToken || '';
  } while (pag);
  var lista = faltou.map(function (id) { return nomes[id] || 'Membro removido'; })
    .sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
  var vieram = total - lista.length, pct = total ? Math.round(vieram / total * 100) : 0;
  mandar(para, 'Ausentes no culto de ' + p.data.split('-').reverse().join('/'), porExtenso(p.data),
    ['Presentes: ' + vieram + ' de ' + total + ' (' + pct + '%)', 'Ausentes: ' + lista.length], lista);
  return {ok: true, para: para.length};
}

function porExtenso(d) {
  var p = d.split('-').map(Number), dia = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
  return ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][dia] + ', ' + p[2] + ' de ' +
    ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][p[1] - 1] + ' de ' + p[0];
}

function limpo(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function mandar(para, assunto, titulo, linhas, lista) {
  var texto = 'Igreja Presbiteriana Maanaim\n' + titulo + '\n\n' + linhas.join('\n');
  var html = '<div style="font-family:Arial,sans-serif;max-width:560px;color:#1c241c">' +
    '<div style="background:#004801;color:#ffffff;padding:16px 20px"><div style="font-size:14px">Igreja Presbiteriana Maanaim</div>' +
    '<div style="font-size:20px;font-weight:bold">' + limpo(titulo) + '</div></div><div style="padding:16px 20px;font-size:16px;line-height:1.5">' +
    linhas.map(function (l) { return '<div>' + limpo(l) + '</div>'; }).join('');
  if (lista) {
    texto += '\n\nQuem faltou:\n' + (lista.length ? lista.map(function (n, i) { return (i + 1) + '. ' + n; }).join('\n') : 'Ninguém');
    html += '<div style="font-weight:bold;padding-top:14px">Quem faltou</div>' +
      (lista.length ? '<ol style="margin:6px 0;padding-left:28px">' + lista.map(function (n) { return '<li>' + limpo(n) + '</li>'; }).join('') + '</ol>' : '<div>Ninguém</div>');
  }
  MailApp.sendEmail({to: para.join(','), subject: assunto, body: texto, htmlBody: html + '</div></div>', name: 'Frequência Maanaim'});
}
