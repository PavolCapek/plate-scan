"""Generate and sign the two-action Scan food share extension on macOS."""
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
with tempfile.TemporaryDirectory() as folder:
    raw = pathlib.Path(folder) / 'Scan food.shortcut'
    raw.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    subprocess.run(['shortcuts', 'sign', '-m', 'anyone', '-i', raw,
                    '-o', root / 'docs/Scan food.shortcut'], check=True)
