// Adds /makecard: turns the character written in the current chat into a real character card.

const DEFAULT_TOKENS = 3000;
const FIELDS = ['NAME', 'DESCRIPTION', 'PERSONALITY', 'SCENARIO', 'FIRST MESSAGE', 'TAGS', 'END'];

// %USER% is a stand-in: SillyTavern would replace a literal {{user}} in the prompt with the persona name.
function buildPrompt(who) {
    const target = who
        ? `the character named "${who}"`
        : 'the most recently finished character';
    return `[OOC: Pause the conversation. Compile ${target} from this chat into a character card.
Use the latest version of every detail. Copy the full character sheet without shortening it. Do not add commentary.
Write %USER% wherever the card refers to the person chatting with the character.
Reply in exactly this layout, keeping each ===HEADING=== on its own line:

===NAME===
the character's name only
===DESCRIPTION===
the full character sheet: background, appearance, clothing, equipment, abilities, mind, and all other details
===PERSONALITY===
a one-line personality summary
===SCENARIO===
the situation in which the chat begins
===FIRST MESSAGE===
the character's full opening message, with actions in *asterisks*
===TAGS===
a few comma-separated tags
===END===]`;
}

function parseSections(text) {
    const heading = new RegExp(`^[^\\w=\\n]*={2,}[ \\t]*(${FIELDS.join('|')})[ \\t]*={2,}[^\\w\\n]*$`, 'gim');
    const matches = [...text.matchAll(heading)];
    const sections = {};
    matches.forEach((match, i) => {
        const start = match.index + match[0].length;
        const end = matches[i + 1]?.index ?? text.length;
        sections[match[1].toUpperCase()] = text.slice(start, end).trim().replace(/%USER%/gi, '{{user}}');
    });
    return sections;
}

function buildCard(sections) {
    return {
        spec: 'chara_card_v2',
        spec_version: '2.0',
        data: {
            name: sections['NAME'].split('\n')[0].replace(/[*_"#]/g, '').trim(),
            description: sections['DESCRIPTION'],
            personality: sections['PERSONALITY'] ?? '',
            scenario: sections['SCENARIO'] ?? '',
            first_mes: sections['FIRST MESSAGE'] ?? '',
            mes_example: '',
            creator_notes: '',
            system_prompt: '',
            post_history_instructions: '',
            alternate_greetings: [],
            tags: (sections['TAGS'] ?? '').split(/[,\n]/).map(x => x.trim()).filter(Boolean),
            creator: '',
            character_version: '',
            extensions: {},
        },
    };
}

async function importCard(card) {
    const context = SillyTavern.getContext();
    const form = new FormData();
    form.append('avatar', new File([JSON.stringify(card)], 'card.json', { type: 'application/json' }));
    form.append('file_type', 'json');
    form.append('user_name', context.name1);

    const headers = { ...context.getRequestHeaders() };
    delete headers['Content-Type']; // the browser sets the multipart boundary itself
    const response = await fetch('/api/characters/import', { method: 'POST', headers, body: form });
    const result = response.ok ? await response.json() : null;
    if (!result?.file_name) {
        throw new Error('SillyTavern rejected the card.');
    }
    await context.getCharacters();
}

// Leave at least half of the context for the chat, or the character gets pushed out of the prompt.
function getReplyLimit(requested) {
    const context = SillyTavern.getContext();
    const contextSize = context.mainApi === 'openai'
        ? Number(context.chatCompletionSettings?.openai_max_context)
        : Number(context.maxContext);
    const wanted = Number(requested) > 0 ? Number(requested) : DEFAULT_TOKENS;
    return contextSize > 0 ? Math.min(wanted, Math.floor(contextSize / 2)) : wanted;
}

let busy = false;

async function makeCard(args, who) {
    const context = SillyTavern.getContext();
    if (busy) {
        toastr.warning('A card is already being made.', 'Make Card');
        return '';
    }
    if (!context.chat.some(message => message.is_user)) {
        toastr.warning('Open the chat where you wrote the character first.', 'Make Card');
        return '';
    }

    busy = true;
    const progress = toastr.info('Writing the card...', 'Make Card', { timeOut: 0, extendedTimeOut: 0 });
    let reply = '';
    try {
        reply = await context.generateQuietPrompt({
            quietPrompt: buildPrompt(String(who ?? '').trim()),
            responseLength: getReplyLimit(args.tokens),
        });
        const sections = parseSections(String(reply ?? ''));
        if (!sections['NAME'] || !sections['DESCRIPTION']) {
            throw new Error('The model did not follow the card layout. Try again, or raise your context size and use tokens=5000.');
        }
        const card = buildCard(sections);
        await importCard(card);

        if (!('END' in sections)) {
            toastr.warning('The reply may have been cut off. Check the card, or raise your context size and retry with tokens=5000.', 'Make Card', { timeOut: 15000 });
        }
        toastr.success(`${card.data.name} is now in your character list.`, 'Make Card', { escapeHtml: true });
        return card.data.name;
    } catch (error) {
        console.error('[Make Card]', error, '\nModel reply:', reply);
        toastr.error(error?.message ?? 'Unknown error', 'Make Card', { timeOut: 15000, escapeHtml: true });
        return '';
    } finally {
        toastr.clear(progress);
        busy = false;
    }
}

const { SlashCommandParser, SlashCommand, SlashCommandArgument, SlashCommandNamedArgument, ARGUMENT_TYPE } = SillyTavern.getContext();

SlashCommandParser.addCommandObject(SlashCommand.fromProps({
    name: 'makecard',
    callback: makeCard,
    returns: 'name of the new character',
    namedArgumentList: [
        SlashCommandNamedArgument.fromProps({
            name: 'tokens',
            description: 'maximum reply length',
            typeList: [ARGUMENT_TYPE.NUMBER],
            defaultValue: String(DEFAULT_TOKENS),
        }),
    ],
    unnamedArgumentList: [
        SlashCommandArgument.fromProps({
            description: 'character name (default: the latest one in the chat)',
            typeList: [ARGUMENT_TYPE.STRING],
        }),
    ],
    helpString: 'Turns the character written in this chat into a character card and adds it to your list.',
}));
