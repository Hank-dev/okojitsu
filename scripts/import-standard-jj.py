#!/usr/bin/env python3
"""Import the original XLSX with stdlib only; repeatable, additive, no D1 writes.

Usage: python3 scripts/import-standard-jj.py /absolute/path/to/workbook.xlsx
Original workbook: libfile_639b88caa79881919da7fc9d11ef2c12.
Reviewed aliases below require equivalent tasks and outcomes, not similar titles.
"""
import collections
import json
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
PREFIX = 'standard-jj-'
# Excel row -> existing library id, or Excel row of the same source/rules.
# Other overlapping topics have different constraints and remain separate games.
ALIASES = {
    21: 20, 198: 10, 633: 10, 161: 160,
    731: 729, 732: 730,
    559: 553, 560: 554,
}
CURATED = [
    ('Guard passing: feet to both sides', [2, 3, 4, 5]),
    ('Entanglements: connection to ankle control', [32, 33, 34, 35]),
    ('Entanglements: inside, outside and combination', [36, 37, 38]),
    ('Entanglements: phase transitions and counters', [39, 40, 41, 42]),
    ('Ankle lock to heel-hook dilemma', [46, 47]),
    ('Consecutive touches to clinch counter', [48, 49]),
    ('Back retention to chest control', [52, 53]),
    ('Half guard frame control and alternation', [58, 59]),
]
# Resolve genuinely incomplete setup references to their named preceding game.
SETUP_CONTEXT = {240: 239, 253: 252, 514: 513, 736: 735}
SETUP_OVERRIDES = {353: "Bottom player has partner's head and one arm trapped between legs, feet locked down partner's back as far as possible. Top player starts on both knees and may now stand up as an additional escape option."}

# These records remain available for manual inspection, but cannot be certified
# from the workbook alone. Do not silently rewrite their original player tasks.
REVIEW_NOTES = {
    134: "Workbook inconsistency: both player-task columns describe guard connection/destabilization, while the outcome assigns shin-to-body contact to the bottom player. Confirm the roles and outcome with the original lesson before using this game.",
    266: "Workbook role ambiguity: the Top Player Task describes the bottom player's actions; the other task is a generic escape instruction. Confirm the player assignments with the original lesson.",
    269: "Workbook role ambiguity: the Top Player Task explicitly describes the bottom player's continuous work, while the other task refers to defending the top player's objectives. Confirm the player assignments with the original lesson.",
    276: "Workbook role ambiguity: the Top Player Task explicitly describes the bottom player's continuous work; the stated top-player outcome is a standing escape. Confirm the player assignments with the original lesson.",
    279: "Workbook role ambiguity: the Top Player Task describes the bottom player's wrestle-up pressure, while the other task refers to defending the top player's objectives. Confirm the player assignments with the original lesson.",
    280: "Workbook role ambiguity: the Top Player Task describes bottom-player shoulder/hip attachments, while the other task refers to defending the top player's objectives. Confirm the player assignments with the original lesson.",
    349: "Workbook grading conflict: this even-start ruleset is labelled Advanced here and Intermediate in Games row 651. Both source records are retained; the grade has not been independently established.",
    651: "Workbook grading conflict: this even-start ruleset is labelled Intermediate here and Advanced in Games row 349. Both source records are retained; the grade has not been independently established.",
    733: "Workbook outcome ambiguity: the attacking task is continuous maintenance, but the source calls maintaining the grip until the defender escapes a win. Confirm the attacker's endpoint/reset interpretation with the original lesson.",
}
# The two task columns are the wrong way round in these rows: their own description
# and win condition give each task to the other player. The value is a leading
# cross-reference that means nothing in the library and is dropped.
SWAPPED_TASKS = {388: '', 389: 'Same as game 3: ', 395: '', 396: 'Same as previous game: ', 400: '', 404: '', 409: '', 411: ''}
SWAP_NOTE = 'The workbook has the two player-task columns the wrong way round here; its own description and win condition name the roles as the library does.'
# The bottom-player task in these rows is a stock sentence that does not fit the game.
BOTTOM_TASKS = {
    254: "Put the top player on their hip and stand up, or finish any leg submission.",
    256: "Same as top player: submit on the legs or close hands around the upper body.",
    263: "Put the top player on their back, take the back, or entangle.",
    274: "Get up and put hands on the top player.",
    275: "Same as top player: keep more hands on them than they have on you.",
    278: "Same as top player: hide both feet inside, then attempt the submission.",
}
BOTTOM_NOTE = "The workbook's bottom-player task here is a stock sentence that does not fit the game; the library takes the task from the win condition and the other player's task."
# Reviewed against the full tasks/outcomes, rather than the title alone.
TYPE_OVERRIDES = {134: 'mixed', 187: 'mixed', 276: 'mixed', 338: 'mixed', 477: 'mixed', 501: 'mixed', 628: 'mixed', 675: 'mixed'}


def normalize(value):
    return re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFKD', value).lower()).strip()


def slug(value):
    return normalize(value).replace(' ', '-')[:85].rstrip('-')


def read_sheets(path):
    with zipfile.ZipFile(path) as z:
        strings = [''.join(t.itertext()) for t in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS)] if 'xl/sharedStrings.xml' in z.namelist() else []
        rels = {x.attrib['Id']: x.attrib['Target'] for x in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
        result = {}
        for sheet in ET.fromstring(z.read('xl/workbook.xml')).findall('m:sheets/m:sheet', NS):
            target = rels[sheet.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']]
            target = target.lstrip('/') if target.startswith('/') else 'xl/' + target
            rows = []
            for row in ET.fromstring(z.read(target)).findall('m:sheetData/m:row', NS):
                cells = {}
                for cell in row:
                    v, inline = cell.find('m:v', NS), cell.find('m:is', NS)
                    value = v.text if v is not None else ''.join(inline.itertext()) if inline is not None else ''
                    if cell.attrib.get('t') == 's':
                        value = strings[int(value)]
                    if value:
                        cells[re.sub(r'\d+', '', cell.attrib['r'])] = value.strip()
                if cells:
                    rows.append((int(row.attrib['r']), cells))
            result[sheet.attrib['name']] = rows
        return result


def taxonomy(row):
    pos, title = normalize(row['C']), normalize(row['B'])
    if re.search(r'front headlock|triangle|armbar|arm lock|armlock|kimura|upper body entangle|arm breaking', pos + ' ' + title):
        return 'submissions', 'Front headlock' if 'headlock' in pos + title else 'Triangle' if 'triangle' in pos + title else 'Kimura' if re.search(r'kimura|figure four', pos + ' ' + title) else 'Armbar'
    if (('leg entangle' in pos or 'entanglement' in pos) and 'guard passing' not in pos) or (re.search(r'entangle|heel hook|heel defense|ankle lock|ankle grab|false grip|toe catch', title) and 'passing' not in title):
        return 'leg-locks', 'Inside entanglements' if 'inside' in title else 'Outside entanglements' if 'outside' in title else 'Leg-entanglement games'
    if re.search(r'all fours|turtle|referee position', title):
        return 'turtle', 'Turtle control & escapes'
    if re.match(r'back control|chest to back|rear strangle|back take maintain chest', title):
        return 'back-control', 'Back control'
    if 'guard passing' in pos or re.search(r'pass|clearing feet|knee pit|knee line|line holding', title):
        return 'guard-passing', 'Half guard' if 'half' in pos else 'Closed guard' if 'closed' in pos or 'close guard' in pos else 'Open guard'
    if re.search(r'pinning|mount|side control|side pin|chest to chest|pins|top pin|top control', pos) or 'pinning' in title:
        return 'pinning', 'Mount' if 'mount' in pos else 'Side control' if 'side' in pos else 'Pinning control'
    if re.search(r'back control|back position|rear mount|chest on back|back mount|chest to back', pos):
        return 'back-control', 'Back control'
    if 'turtle' in pos or 'all fours' in pos or 'referee position' in title:
        return 'turtle', 'Turtle control & escapes'
    if re.search(r'stand up|get up|getting up|standup escape', title):
        return 'stand-up', 'Get-ups & escapes'
    if re.search(r'guard|seated|double c|bottom attack', pos) or re.search(r'belly up|leg outside position', title):
        return 'guard', 'Half guard' if 'half guard' in pos + title else 'Closed guard' if re.search(r'closed guard|close guard', pos + ' ' + title) else 'Seated open guard' if 'seated' in pos else 'Supine open guard'
    if re.search(r'standing|standup|clinch|takedown|single leg', pos):
        return 'standing', 'Single-leg connections' if 'single leg' in pos + title else 'Hand fighting' if re.search(r'hand fight|handfight|elbow position', title) else 'Clinch & takedowns'
    return 'whole-space', 'Whole-space games'


def level(row):
    value = row['D'].lower()
    return 'advanced' if 'advanced' in value else 'intermediate' if 'intermediate' in value else 'beginner'


def game_type(row):
    outcome = row['K'].lower()
    no_win = r'\bno (?:(?:terminal|formal|set|fixed) )?(?:win(?:ning)?(?: condition)?|way to win)\b'
    continuous = 'continuous' in outcome or 'as long as possible' in outcome or bool(re.search(no_win, outcome))
    positive_outcome = re.sub(no_win, '', outcome)
    terminal = bool(re.search(r'\b(?:win|wins|first|tap|submit|escape|break|free)\b', positive_outcome))
    if re.search(no_win, outcome):
        # A named player's lack of an endpoint is asymmetric, even when the
        # opposing endpoint is written as "Defender: stand and turn" rather
        # than using the word "wins". Unqualified no-win rounds are continuous.
        named_role = re.search(r'\b(?:top|bottom|attacker|defender|attacking player|defending player|underhook player|overhook player|josh|george)\b', outcome)
        return 'mixed' if named_role or terminal else 'continuous'
    return 'mixed' if continuous and terminal else 'continuous' if continuous else 'terminal'


def skills(row):
    text = normalize(' '.join(row.get(c, '') for c in 'FGHIJK'))
    values = ['connection']
    for skill, pattern in [('distance', r'distance|space|close|far|post|hook'), ('destabilize', r'destabil|balance|fall|butt|hands to mat|hips to mat'), ('segment', r'clear|knee line|knee pit|outside|inside position'), ('isolate', r'isolat|arm lock|armlock|heel|ankle lock|strangle|submission'), ('immobilize', r'immobili|pin|hold|maintain|keep.*down')]:
        if re.search(pattern, text):
            values.append(skill)
    return values


def main():
    sheets = read_sheets(sys.argv[1])
    raw_games = next(rows for name, rows in sheets.items() if name.endswith('Games'))
    assert raw_games[0][1]['M'] == 'Source' and raw_games[0][1]['I'] == 'Top Player Task'
    rows = dict(raw_games[1:])
    base = [g for g in json.loads((ROOT / 'src/data/games.json').read_text(encoding='utf-8')) if not g['id'].startswith(PREFIX)]
    base_ids = {g['id'] for g in base}
    ids = {n: f"{PREFIX}{int(r['A']):04d}-{slug(r['B'])}" for n, r in rows.items()}
    for n, target in ALIASES.items():
        ids[n] = ids[target] if isinstance(target, int) else target
        assert ids[n] in base_ids or isinstance(target, int)
    tasks = {n: (r['I'], r['J']) for n, r in rows.items()}
    for n, reference in SWAPPED_TASKS.items():
        bottom = rows[n]['J'].removeprefix(reference)
        tasks[n] = (bottom[0].upper() + bottom[1:], rows[n]['I'])
    for n, bottom in BOTTOM_TASKS.items():
        tasks[n] = (rows[n]['I'], bottom)
    imported, manifest_rows = [], []
    titles = collections.Counter(r['B'] for n, r in rows.items() if n not in ALIASES)
    for n, r in rows.items():
        assert all(r.get(c) for c in 'ABCDGHIJKM'), f'Incomplete source row {n}'
        record = {'row': n, 'entry': int(r['A']), 'title': r['B'], 'source': r['M'], 'sourceDifficulty': r['D'], 'sourcePosition': r['C'], 'gameId': ids[n], 'disposition': 'reused' if n in ALIASES else 'added'}
        if n in ALIASES:
            record['sourceRecord'] = r
            record['reason'] = 'Reviewed equivalent setup, player tasks and outcomes; existing instructions and ids retained.'
        else:
            category, subcategory = taxonomy(r)
            setup = r['H']
            if n in SETUP_CONTEXT:
                record.update({'sourceSetup': setup, 'setupContextRow': SETUP_CONTEXT[n]})
                setup = rows[SETUP_CONTEXT[n]]['H'] + '\n' + setup
            if n in SETUP_OVERRIDES:
                record.update({'sourceSetup': setup, 'setupContextRow': n - 1})
                setup = SETUP_OVERRIDES[n]
            imported.append({
                'id': ids[n], 'title': r['B'] if titles[r['B']] == 1 else f"{r['B']} — {r['M']}",
                'category': category, 'subcategory': subcategory, 'subcategories': [],
                'source': f"Standard JJ — {r['M']}", 'level': level(r), 'type': TYPE_OVERRIDES.get(n, game_type(r)),
                'startingPosition': setup,
                'players': [{'role': label, 'objective': task, 'winCondition': task, 'constraints': []} for label, task in zip(('Top player / Player 1', 'Bottom player / Player 2'), tasks[n])],
                'constraints': [], 'designRationale': r['G'], 'roundOutcome': r['K'],
                'progressionNotes': r.get('L', '') + (f"\nSource difficulty: {r['D']}" if '–' in r['D'] else ''),
                'tags': list(dict.fromkeys(['standard-jj', *[tag.strip() for tag in r.get('F', '').split(',') if tag.strip()], f"format:{r.get('E', 'Unspecified')}"])),
                'skills': skills(r), 'progression': None, 'sourceUrl': None,
            })
            if n in SWAPPED_TASKS or n in BOTTOM_TASKS:
                record['taskCorrection'] = SWAP_NOTE if n in SWAPPED_TASKS else BOTTOM_NOTE
            if n in REVIEW_NOTES:
                record['reviewNote'] = REVIEW_NOTES[n]
                imported[-1]['tags'].append('source-review')
                imported[-1]['progressionNotes'] = 'Source needs review: ' + REVIEW_NOTES[n] + '\n\n' + imported[-1]['progressionNotes']
        manifest_rows.append(record)
    by_id = {g['id']: g for g in imported}
    ladders, assigned = [], set()

    def ladder(label, game_ids, evidence):
        if len(game_ids) < 2 or len(set(game_ids)) != len(game_ids) or any(i not in by_id or i in assigned for i in game_ids):
            return
        chain = PREFIX + slug(label) + '-' + str(len(ladders) + 1)
        for i, game_id in enumerate(game_ids):
            provenance = 'Coach sequence: ' if evidence['kind'] == 'curated-from-game-progression-notes' else ''
            by_id[game_id]['progression'] = {'chain': chain, 'chainLabel': 'Standard JJ · ' + provenance + label, 'step': i + 1, 'totalSteps': len(game_ids), 'prevId': game_ids[i - 1] if i else None, 'nextId': game_ids[i + 1] if i + 1 < len(game_ids) else None}
        assigned.update(game_ids)
        ladders.append({'chain': chain, 'label': label, 'gameIds': game_ids, 'evidence': evidence})

    for label, numbers in CURATED:
        ladder(label, [ids[n] for n in numbers], {'kind': 'curated-from-game-progression-notes', 'rows': numbers})

    title_index = collections.defaultdict(set)
    for n, r in rows.items():
        title_index[(r['M'], normalize(r['B']))] |= {ids[n]}
    source_edges, edges = [], collections.defaultdict(list)
    for n, r in next(rs for name, rs in sheets.items() if 'Progressions' in name)[1:]:
        a = title_index.get((r.get('G'), normalize(r.get('A', ''))), set())
        b = title_index.get((r.get('G'), normalize(r.get('B', ''))), set())
        entry = {'row': n, 'from': r.get('A', ''), 'to': r.get('B', ''), 'source': r.get('G', ''), 'when': r.get('D', ''), 'how': r.get('E', ''), 'rationale': r.get('F', '')}
        if len(a) == len(b) == 1:
            start, end = next(iter(a)), next(iter(b))
            if start != end:
                entry.update({'fromId': start, 'toId': end})
                if start in by_id:
                    note = '\n'.join(filter(None, [f"Next: {entry['to']}", f"When: {entry['when']}" if entry['when'] else '', f"Change: {entry['how']}" if entry['how'] else '', f"Why: {entry['rationale']}" if entry['rationale'] else '']))
                    by_id[start]['progressionNotes'] = '\n\n'.join(filter(None, [by_id[start]['progressionNotes'], note]))
                if start in by_id and end in by_id and start not in assigned and end not in assigned:
                    edges[r['G']].append((start, end, n))
        source_edges.append(entry)

    for source, links in edges.items():
        outgoing, incoming = collections.defaultdict(set), collections.defaultdict(set)
        for a, b, _ in links:
            outgoing[a].add(b)
            incoming[b].add(a)
        for start in sorted(outgoing):
            if incoming[start] or len(outgoing[start]) != 1:
                continue
            path, current = [start], start
            while len(outgoing[current]) == 1:
                nxt = next(iter(outgoing[current]))
                if len(incoming[nxt]) != 1 or nxt in path or len(outgoing[nxt]) > 1:
                    break
                path.append(nxt)
                current = nxt
            relevant = [n for a, b, n in links if a in path and b in path]
            label = source.removeprefix('Skool') + ': ' + by_id[start]['title'].removesuffix(' Game')
            ladder(label, path, {'kind': 'exact-source-and-title-links', 'progressionRows': relevant})

    games = base + imported
    assert len({g['id'] for g in games}) == len(games)
    counts = dict(collections.Counter(g['category'] for g in games))
    (ROOT / 'src/data/games.json').write_text(json.dumps(games, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    (ROOT / 'src/data/games-meta.json').write_text(json.dumps({'totalGames': len(games), 'categories': counts}, indent=2) + '\n', encoding='utf-8', newline='\n')
    manifest = {'workbook': '@Standard JJ — Greg Souders Knowledge Base.xlsx', 'libraryFileId': 'libfile_639b88caa79881919da7fc9d11ef2c12', 'sheet': '🎮 Games', 'sourceCount': len(rows), 'addedCount': len(imported), 'reusedCount': len(ALIASES), 'difficultyCounts': dict(collections.Counter(g['level'] for g in imported)), 'categoryCounts': dict(collections.Counter(g['category'] for g in imported)), 'rows': manifest_rows, 'ladders': ladders, 'sourceProgressions': source_edges, 'mappingNotes': ['Player labels follow the source column headings; tasks are verbatim even where attacker/bottom roles differ.', 'Game types, skill tags and category mappings are inferred from source tasks and positions.', 'Mixed difficulty ranges use their upper endpoint; original grades are retained here and in progression notes.', 'Only exact same-source progression title matches form automatic ladders; unresolvable/branching links remain coaching notes and audit records.', 'Source links are omitted where the workbook supplies no verifiable URL. Existing games, overrides and sessions are not rewritten.']}
    (ROOT / 'docs/standard-jj-import.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    print(json.dumps({'sourceRows': len(rows), 'added': len(imported), 'reused': len(ALIASES), 'ladders': len(ladders), 'ladderGames': len(assigned), 'exactSourceLinks': sum('fromId' in e for e in source_edges), 'levels': manifest['difficultyCounts'], 'categories': manifest['categoryCounts']}))


if __name__ == '__main__':
    main()
