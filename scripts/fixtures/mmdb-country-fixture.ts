// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Writes a tiny IPv4 MaxMind DB (mmdb) country file for tests (item 302), in the layout DB-IP "IP to Country Lite"
 * and GeoLite2 Country use: `{ country: { iso_code } }`. Synthetic data only; no download.
 * Format: https://maxmind.github.io/MaxMind-DB/ (24-bit records, data section, metadata).
 */

type Value = string | number | bigint | Value[] | { [k: string]: Value };

function ctrl(type: number, size: number): Buffer {
    const out: number[] = [];
    const typeBits = type <= 7 ? type << 5 : 0;
    if (size < 29) out.push(typeBits | size);
    else if (size < 29 + 256) out.push(typeBits | 29, size - 29);
    else throw new Error('fixture value too large');
    if (type > 7) out.push(type - 7);
    return Buffer.from(out);
}

function uintBytes(n: bigint): Buffer {
    const bytes: number[] = [];
    const zero = BigInt(0), mask = BigInt(255), eight = BigInt(8);
    while (n > zero) { bytes.unshift(Number(n & mask)); n >>= eight; }
    return Buffer.from(bytes);
}

function encode(v: Value, uintType = 6): Buffer {
    if (typeof v === 'string') {
        const b = Buffer.from(v, 'utf8');
        return Buffer.concat([ctrl(2, b.length), b]);
    }
    if (typeof v === 'number' || typeof v === 'bigint') {
        const b = uintBytes(BigInt(v));
        return Buffer.concat([ctrl(uintType, b.length), b]);
    }
    if (Array.isArray(v)) return Buffer.concat([ctrl(11, v.length), ...v.map(x => encode(x))]);
    const entries = Object.entries(v);
    return Buffer.concat([ctrl(7, entries.length), ...entries.flatMap(([k, x]) => [encode(k), encodeField(k, x)])]);
}

/** Metadata fields have fixed types in the spec. */
function encodeField(key: string, v: Value): Buffer {
    if (key === 'build_epoch') return encode(v, 9); // uint64
    if (['record_size', 'ip_version', 'binary_format_major_version', 'binary_format_minor_version'].includes(key)) return encode(v, 5); // uint16
    return encode(v);
}

interface Node { child: [Node | number | null, Node | number | null] }

/**
 * @param networks `[cidr, iso_code]`, IPv4 only (e.g. `['198.51.100.0/24', 'US']`)
 * @param buildEpoch database build date (the age checks read this)
 */
export function countryMmdb(networks: [string, string][], buildEpoch: Date): Buffer {
    // data section: one record per distinct country
    const dataParts: Buffer[] = [];
    const offsetOf = new Map<string, number>();
    let dataLen = 0;
    for (const [, code] of networks) {
        if (offsetOf.has(code)) continue;
        const rec = encode({ country: { iso_code: code } });
        offsetOf.set(code, dataLen);
        dataParts.push(rec);
        dataLen += rec.length;
    }
    // search tree (binary trie over the 32 address bits)
    const root: Node = { child: [null, null] };
    const nodes: Node[] = [root];
    for (const [cidr, code] of networks) {
        const [ip, bitsStr] = cidr.split('/');
        const bits = Number(bitsStr);
        const addr = ip.split('.').reduce((a, o) => (a * 256) + Number(o), 0);
        let node = root;
        for (let i = 0; i < bits; i++) {
            const bit = Math.floor(addr / 2 ** (31 - i)) % 2;
            if (i === bits - 1) { node.child[bit] = -1 - offsetOf.get(code)!; break; }
            let next = node.child[bit];
            if (!(next && typeof next === 'object')) {
                next = { child: [null, null] };
                nodes.push(next);
                node.child[bit] = next;
            }
            node = next;
        }
    }
    const nodeCount = nodes.length;
    const index = new Map(nodes.map((n, i) => [n, i]));
    const tree = Buffer.alloc(nodeCount * 6);
    nodes.forEach((n, i) => {
        n.child.forEach((c, side) => {
            const value = c === null ? nodeCount
                : typeof c === 'number' ? nodeCount + 16 + (-1 - c)
                : index.get(c)!;
            tree.writeUIntBE(value, i * 6 + side * 3, 3);
        });
    });
    const metadata = encode({
        node_count: nodeCount,
        record_size: 24,
        ip_version: 4,
        database_type: 'DBIP-Country-Lite',
        languages: ['en'],
        binary_format_major_version: 2,
        binary_format_minor_version: 0,
        build_epoch: BigInt(Math.floor(buildEpoch.getTime() / 1000)),
        description: { en: 'AI WorkDeck test fixture' },
    } as Value);
    return Buffer.concat([tree, Buffer.alloc(16), ...dataParts,
        Buffer.from('ABCDEF4D61784D696E642E636F6D', 'hex'), metadata]);
}

/** One documentation/shared-address block per test country; anything else is not in the fixture (unknown). */
export const FIXTURE_NETWORKS: [string, string][] = [
    ['198.51.100.0/24', 'US'], ['203.0.113.0/24', 'CN'], ['192.0.2.0/24', 'HK'], ['100.64.0.0/24', 'MO'],
    ['100.64.1.0/24', 'JP'], ['100.64.2.0/24', 'RU'], ['100.64.3.0/24', 'VE'], ['100.64.4.0/24', 'UA'],
    ['100.64.5.0/24', 'SG'], ['100.64.6.0/24', 'GB'],
];

/** A test address inside the country's fixture block; `XX` gives an address the fixture does not know. */
export function fixtureIp(country: string): string {
    if (country === 'XX') return '100.64.200.9';
    const net = FIXTURE_NETWORKS.find(([, c]) => c === country);
    if (!net) throw new Error(`no fixture network for ${country}`);
    return net[0].replace(/\.0\/24$/, '.7');
}
