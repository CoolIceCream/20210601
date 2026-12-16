/* ============================================================
 * core/savecode.js · 存档码导出 / 导入（1.2.2）
 *
 * 本地存档是跟着设备 / 浏览器走的。换手机、换浏览器时，
 * 把存档压成一串文本（「存档码」）复制走，在新设备粘贴导入即可。
 *
 * 格式：AQ1.<base64url(JSON)>.<4 位校验>
 *   · 只用 A-Z a-z 0-9 - _ 和点，微信 / 短信 / 记事本都能完整带着走
 *   · JSON 是 core/save.js 的 serialize() 结果，带版本号 v，
 *     导入时走 save.adopt() 同一套解析与迁移，不另写一套读档逻辑
 *   · 校验位抓「少复制了一段 / 多粘贴了字」这类手滑
 *   · 不依赖 btoa / Buffer，纯手写 UTF-8 + base64url，小游戏里也能跑
 * ============================================================ */

var save = require('./save.js');

var PREFIX = 'AQ1';
var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
var INV = {};
(function () {
    for (var i = 0; i < B64.length; i++) INV[B64.charAt(i)] = i;
})();

/* ---------------- UTF-8 ---------------- */

function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
        var c = str.charCodeAt(i);
        if (c < 0x80) {
            out.push(c);
        } else if (c < 0x800) {
            out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
        } else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
            var c2 = str.charCodeAt(++i);
            var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
            out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
        } else {
            out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        }
    }
    return out;
}

function utf8Str(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length;) {
        var b = bytes[i++];
        if (b < 0x80) {
            out += String.fromCharCode(b);
        } else if (b >= 0xC0 && b < 0xE0) {
            if (i >= bytes.length) return null;
            out += String.fromCharCode(((b & 31) << 6) | (bytes[i++] & 63));
        } else if (b >= 0xE0 && b < 0xF0) {
            if (i + 1 >= bytes.length) return null;
            var c = ((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
            out += String.fromCharCode(c);
        } else if (b >= 0xF0 && b < 0xF8) {
            if (i + 2 >= bytes.length) return null;
            var cp = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
            cp -= 0x10000;
            out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023));
        } else {
            return null;
        }
    }
    return out;
}

/* ---------------- base64url ---------------- */

function b64e(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 3) {
        var b0 = bytes[i];
        var b1 = bytes[i + 1];
        var b2 = bytes[i + 2];
        s += B64.charAt(b0 >> 2);
        if (b1 === undefined) {
            s += B64.charAt((b0 & 3) << 4);
            break;
        }
        s += B64.charAt(((b0 & 3) << 4) | (b1 >> 4));
        if (b2 === undefined) {
            s += B64.charAt((b1 & 15) << 2);
            break;
        }
        s += B64.charAt(((b1 & 15) << 2) | (b2 >> 6));
        s += B64.charAt(b2 & 63);
    }
    return s;
}

function b64d(str) {
    var out = [];
    var buf = 0;
    var bits = 0;
    for (var i = 0; i < str.length; i++) {
        var v = INV[str.charAt(i)];
        if (v === undefined) return null;
        buf = (buf << 6) | v;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push((buf >> bits) & 0xFF);
        }
    }
    /* 多余 bit 必须是 0（编码时不会留垃圾位）；否则说明被改过 */
    if (bits > 0 && (buf & ((1 << bits) - 1)) !== 0) return null;
    return out;
}

/* ---------------- 校验位 ---------------- */

/* FNV-1a 32 位，取低 24 位转成 4 个 base64url 字符 */
function hash32(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
    }
    return h >>> 0;
}

function checksum(body) {
    var h = hash32(body) & 0xFFFFFF;
    return B64.charAt((h >> 18) & 63) + B64.charAt((h >> 12) & 63) +
        B64.charAt((h >> 6) & 63) + B64.charAt(h & 63);
}

/* ---------------- 导出 / 导入 ---------------- */

/* 裸存档对象 → 存档码（测试和特殊迁移用；正常导出走 encode） */
function encodeRaw(raw) {
    var body = b64e(utf8Bytes(JSON.stringify(raw)));
    return PREFIX + '.' + body + '.' + checksum(body);
}

/* state → 存档码 */
function encode(state) {
    var raw = save.serialize(state);
    /* savedAt 每次都变：去掉它，同样的进度永远导出同一串码，方便玩家比对 */
    delete raw.savedAt;
    return encodeRaw(raw);
}

/* 存档码 → { ok:true, raw, version } | { ok:false, reason:'empty'|'format'|'checksum' }
 * 只做解码与结构校验；能不能读成 state 由 save.adopt(raw) 判断（版本迁移也在那边）。 */
function decode(code) {
    if (typeof code !== 'string') return { ok: false, reason: 'empty' };
    /* 容忍粘贴时带进来的空格、换行、全角空格、零宽字符 */
    var s = code.replace(/[\s\u200b-\u200d\ufeff]+/g, '');
    if (!s) return { ok: false, reason: 'empty' };

    var parts = s.split('.');
    if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, reason: 'format' };
    if (checksum(parts[1]) !== parts[2]) return { ok: false, reason: 'checksum' };

    var bytes = b64d(parts[1]);
    if (!bytes || !bytes.length) return { ok: false, reason: 'format' };
    var json = utf8Str(bytes);
    if (json == null) return { ok: false, reason: 'format' };

    var raw;
    try {
        raw = JSON.parse(json);
    } catch (e) {
        return { ok: false, reason: 'format' };
    }
    if (!raw || typeof raw !== 'object' || typeof raw.v !== 'number') {
        return { ok: false, reason: 'format' };
    }
    return { ok: true, raw: raw, version: raw.v };
}

module.exports = {
    PREFIX: PREFIX,
    encode: encode,
    encodeRaw: encodeRaw,
    decode: decode
};
