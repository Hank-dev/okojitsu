#!/usr/bin/env python3
"""Read-only source audit. Independent of import-standard-jj.py and its reader.

Usage: python3 scripts/audit-standard-jj.py WORKBOOK [REPORT_JSON]
"""
import collections
import hashlib
import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent.parent
MAIN = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'


def source_tables(path):
    with ZipFile(path) as archive:
        strings = []
        if 'xl/sharedStrings.xml' in archive.namelist():
            tree = ElementTree.fromstring(archive.read('xl/sharedStrings.xml'))
            strings = [''.join(t.text or '' for t in item.iter(MAIN + 't')) for item in tree]
        relationships = ElementTree.fromstring(archive.read('xl/_rels/workbook.xml.rels'))
        locations = {item.attrib['Id']: item.attrib['Target'] for item in relationships}
        book = ElementTree.fromstring(archive.read('xl/workbook.xml'))
        tables = {}
        for sheet in book.find(MAIN + 'sheets'):
            location = locations[sheet.attrib[REL]]
            location = location.lstrip('/') if location.startswith('/') else 'xl/' + location
            parsed = ElementTree.fromstring(archive.read(location))
            table = {}
            for record in parsed.find(MAIN + 'sheetData'):
                values = {}
                for cell in record:
                    address = cell.attrib['r']
                    col = ''.join(c for c in address if c.isalpha())
                    value = cell.find(MAIN + 'v')
                    if cell.attrib.get('t') == 's':
                        text = strings[int(value.text)]
                    elif cell.attrib.get('t') == 'inlineStr':
                        text = ''.join(t.text or '' for t in cell.iter(MAIN + 't'))
                    else:
                        text = value.text if value is not None else ''
                    if text and text.strip():
                        values[col] = text.strip()
                if values:
                    table[int(record.attrib['r'])] = values
            tables[sheet.attrib['name']] = table
        return tables


def title_key(text):
    return re.sub('[^a-z0-9]+', ' ', unicodedata.normalize('NFKD', text).lower()).strip()


def source_level(text):
    words = set(re.findall('[a-z]+', text.lower()))
    return next(level for level in ['advanced', 'intermediate', 'beginner'] if level in words)


def main():
    workbook = Path(sys.argv[1])
    tables = source_tables(workbook)
    rows = dict(tables['🎮 Games'])
    assert rows.pop(1)['B'] == 'Game Title'
    progressions = dict(tables['🔗 Progressions'])
    assert progressions.pop(1)['A'] == 'From Game'
    manifest = json.loads((ROOT / 'docs/standard-jj-import.json').read_text(encoding='utf-8'))
    catalog = json.loads((ROOT / 'src/data/games.json').read_text(encoding='utf-8'))
    games = {game['id']: game for game in catalog}
    assert len(games) == len(catalog), 'duplicate ids'
    assert len(rows) == manifest['sourceCount'] == len(manifest['rows'])
    assert set(rows) == {entry['row'] for entry in manifest['rows']}
    counts = collections.Counter()
    records_by_id = collections.defaultdict(list)
    reviewed = []
    for entry in manifest['rows']:
        row = rows[entry['row']]
        game = games[entry['gameId']]
        records_by_id[entry['gameId']].append(entry)
        for source, imported in [('B', 'title'), ('C', 'sourcePosition'), ('D', 'sourceDifficulty'), ('M', 'source')]:
            assert row[source] == entry[imported], (entry['row'], imported)
        assert game['level'] == source_level(row['D']), ('difficulty lost', entry['row'])
        counts['difficulty_labels_retained'] += 1
        if entry['disposition'] == 'reused':
            assert entry['sourceRecord'] == row, ('merged original lost', entry['row'])
            counts['merged_records_with_full_original_retained'] += 1
            continue
        counts['new_games'] += 1
        expected_title = entry.get('displayTitle', row['B'])
        assert game['title'] == expected_title or game['title'] == row['B'] + ' — ' + row['M'], ('display title changed', entry['row'])
        assert game['source'] == 'Standard JJ — ' + row['M']
        assert game['designRationale'] == row['G'], ('rationale changed', entry['row'])
        assert game['roundOutcome'] == row['K'], ('outcome changed', entry['row'])
        counts['verbatim_rationales'] += 1
        counts['verbatim_round_outcomes'] += 1
        for column, player in [('I', 0), ('J', 1)]:
            assert game['players'][player]['objective'] == row[column], ('task changed', entry['row'], column)
            counts['verbatim_player_tasks'] += 1
        if row.get('L'):
            assert row['L'] in game['progressionNotes'], ('notes lost', entry['row'])
            counts['original_progression_notes_retained'] += 1
        if game['startingPosition'] == row['H']:
            counts['verbatim_setups'] += 1
        else:
            assert entry['sourceSetup'] == row['H']
            context = rows[entry['setupContextRow']]
            assert context['M'] == row['M']
            if entry['row'] == 353:
                assert 'may now stand up' in game['startingPosition']
                assert 'cannot stand up' not in game['startingPosition']
                assert 'may stand up' in row['H']
            else:
                assert game['startingPosition'] == context['H'] + '\n' + row['H']
            counts['resolved_setups_with_original_retained'] += 1
        tags = [t.strip() for t in row.get('F', '').split(',') if t.strip()]
        assert all(tag in game['tags'] for tag in tags)
        assert 'format:' + row.get('E', 'Unspecified') in game['tags']
        if entry.get('reviewNote'):
            assert 'source-review' in game['tags']
            assert entry['reviewNote'] in game['progressionNotes']
            reviewed.append({'row': entry['row'], 'title': entry['title'], 'reason': entry['reviewNote']})
    assert counts['new_games'] == manifest['addedCount']
    assert counts['merged_records_with_full_original_retained'] == manifest['reusedCount']
    assert len(manifest['sourceProgressions']) == len(progressions)
    links = set()
    for entry in manifest['sourceProgressions']:
        source = progressions[entry['row']]
        for col, key in [('A', 'from'), ('B', 'to'), ('D', 'when'), ('E', 'how'), ('F', 'rationale'), ('G', 'source')]:
            assert source.get(col, '') == entry[key], ('progression text changed', entry['row'], col)
        if 'fromId' in entry:
            for label, id_key in [('from', 'fromId'), ('to', 'toId')]:
                assert any(record['source'] == entry['source'] and title_key(record['title']) == title_key(entry[label]) for record in records_by_id[entry[id_key]])
            links.add((entry['fromId'], entry['toId']))
    ladder_counts = collections.Counter()
    for ladder in manifest['ladders']:
        ids = ladder['gameIds']
        assert len(set(ids)) == len(ids) >= 2
        kind = ladder['evidence']['kind']
        ladder_counts[kind] += 1
        for index, id in enumerate(ids):
            p = games[id]['progression']
            assert p['chain'] == ladder['chain']
            assert p['step'] == index + 1 and p['totalSteps'] == len(ids)
            assert p['prevId'] == (ids[index - 1] if index else None)
            assert p['nextId'] == (ids[index + 1] if index + 1 < len(ids) else None)
            if kind == 'exact-source-and-title-links' and index:
                assert (ids[index - 1], id) in links, ('unsupported ladder edge', ladder['chain'])
            if kind == 'curated-from-game-progression-notes':
                assert ladder['evidence']['rows'], ('missing sequence evidence', ladder['chain'])
            provenance = 'Coach sequence: ' if kind == 'curated-from-game-progression-notes' else ''
            assert p['chainLabel'] == ladder.get('displayLabel', 'Standard JJ · ' + provenance + ladder['label'])
    original = json.loads(subprocess.check_output(['git', 'show', 'HEAD:src/data/games.json'], cwd=ROOT))
    existing = [game for game in original if not game['id'].startswith('standard-jj-')]
    def rules(game):
        value = {key: item for key, item in game.items() if key not in ['title', 'subcategory', 'subcategories', 'progression']}
        if game.get('progression'):
            value['progression'] = {key: item for key, item in game['progression'].items() if key != 'chainLabel'}
        return value
    assert all(rules(games[game['id']]) == rules(game) for game in existing), 'existing game rules changed'
    report = {
        'workbookSha256': hashlib.sha256(workbook.read_bytes()).hexdigest(),
        'source': manifest['workbook'], 'sourceGames': len(rows),
        'dashboardGameCount': int(tables['📋 Dashboard'][3]['B']),
        'checks': dict(counts), 'existingGameRulesUnchanged': len(existing),
        'sourceProgressionsRetained': len(progressions), 'exactMappedLinks': len(links),
        'ladders': dict(ladder_counts), 'sourceRecordsNeedingReview': reviewed,
        'limitations': [
            'Fidelity is checked against the XLSX, not against the original recordings or transcripts.',
            'Difficulty labels belong to the workbook; categories, skills and game types are import interpretations.',
            'Coach sequences are inferred from progression notes; their evidence is recorded in the import manifest.',
            'The full original records of merged rows remain in the manifest; equivalence is a reviewed semantic judgement, not verbatim equality.',
        ],
        'result': 'PASS: all asserted source-fidelity and structural checks',
    }
    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    main()
