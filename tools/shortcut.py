"""Generate and sign the manual or personal automatic Scan food share extension on macOS."""
import argparse
import hashlib
import pathlib
import plistlib
import subprocess
import tempfile

root = pathlib.Path(__file__).resolve().parents[1]
prompt = (root / 'docs/prompt.txt').read_text()
result_id = '22E8EBF9-F1B1-4B27-8E52-07D684A261C7'
attachment = {'Type': 'ExtensionInput'}
token = {'WFSerializationType': 'WFTextTokenString', 'Value': {
    'string': '\ufffc\n' + prompt, 'attachmentsByRange': {'{0, 1}': attachment}}}
result = {'WFSerializationType': 'WFTextTokenAttachment', 'Value': {
    'Type': 'ActionOutput', 'OutputUUID': result_id, 'OutputName': 'Response'}}


def action(name, **params):
    return {'WFWorkflowActionIdentifier': 'is.workflow.actions.' + name,
            'WFWorkflowActionParameters': params}


workflow = {
    'WFWorkflowName': 'Scan food',
    'WFWorkflowIcon': {'WFWorkflowIconStartColor': 2071128575,
                       'WFWorkflowIconGlyphNumber': 61440},
    'WFWorkflowMinimumClientVersion': 900,
    'WFWorkflowMinimumClientVersionString': '900',
    'WFWorkflowTypes': ['ActionExtension'],
    'WFWorkflowHasShortcutInputVariables': True,
    'WFWorkflowInputContentItemClasses': ['WFImageContentItem', 'WFStringContentItem'],
    'WFWorkflowOutputContentItemClasses': [],
    'WFWorkflowHasOutputFallback': False,
    'WFWorkflowImportQuestions': [],
    'WFQuickActionSurfaces': [],
    'WFWorkflowActions': [
        action('askllm', WFLLMModel='ChatGPT', WFLLMPrompt=token,
               WFGenerativeResultType='Text', FollowUp=False, UUID=result_id),
        action('setclipboard', WFInput=result, WFLocalOnly=True,
               WFClipboardLocalOnly=True, UUID='6FAA952F-F57B-44E8-A9CD-18C332F2F100')
    ]
}
def text(value, source=None):
    content = {'string': value}
    if source:
        content['attachmentsByRange'] = {'{0, 1}': source['Value']}
    return {'WFSerializationType': 'WFTextTokenString', 'Value': content}


def field(name, value):
    item = {'WFItemType': 0, 'WFKey': text(name), 'WFValue': value}
    return {'WFSerializationType': 'WFDictionaryFieldValue',
            'Value': {'WFDictionaryFieldValueItems': [item]}}


parser = argparse.ArgumentParser()
parser.add_argument('--automatic', action='store_true')
destination = root / 'docs/Scan food.shortcut'
if parser.parse_args().automatic:
    private = pathlib.Path.home() / '.plate-scan'
    code = (private / 'connection.txt').read_text().strip()
    if len(code) != 43:
        raise ValueError('Invalid connection file')
    write_key = hashlib.sha256(('plate-scan/results/write/' + code).encode()).hexdigest()
    workflow['WFWorkflowName'] = 'Scan food Auto'
    destination = private / 'Scan food Auto.shortcut'
    workflow['WFWorkflowActions'].append(action(
        'downloadurl',
        WFURL=text('https://plate-scan-results.platescan-pc-518317.workers.dev/submit'),
        WFHTTPMethod='POST', WFHTTPBodyType='JSON',
        WFHTTPHeaders=field('Authorization', text('Bearer ' + write_key)),
        WFJSONValues=field('result', text('\ufffc', result)),
    ))

with tempfile.TemporaryDirectory() as folder:
    raw = pathlib.Path(folder) / destination.name
    raw.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    subprocess.run(['shortcuts', 'sign', '-m', 'anyone', '-i', raw,
                    '-o', destination], check=True)
    if destination.parent != root / 'docs':
        destination.chmod(0o600)
