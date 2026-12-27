/** CoreFunctions.js
 * A place for functions that are required for proper functionality
 * This is loaded from Load.js and LoadCharacterPage.js
 * so be thoughtful about which functions go in this file
 * */

/** The first time we load, collect all the things that we need.
 * Remember that this is injected from both Load.js and LoadCharacterPage.js
 * If you need to add things for when AboveVTT is actively running, do that in Startup.js
 * If you need to add things for when the CharacterPage is running, do that in CharacterPage.js
 * If you need to add things for all of the above situations, do that here */
var CONDITIONS = {};

const STANDARD_CONDITIONS = ["Blinded", "Charmed", "Deafened", "Exhaustion", "Frightened", "Grappled", "Incapacitated", "Invisible", "Paralyzed", "Petrified", "Poisoned", "Prone", "Restrained", "Stunned", "Unconscious"];

const CUSTOM_CONDITIONS = ["Concentration(Reminder)", 'Reaction Used',"Flying", "Burning", "Rage", "Blessed", "Baned",
							"Bloodied", "Advantage", "Disadvantage", "Bardic Inspiration", "Hasted",
							"#1A6AFF", "#FF7433", "#FF4D4D", "#FFD433", "#884DFF", "#86FF66", "#33ffe3", "#c333ff", "#1e0066", "#656565"];

/**This is used to prevent double rolls from mobile/touch devices anywhere we assign pointerdown events to trigger a roll */
function bindTouchAwareRollHandler(elements, eventNamespace, handler) {
  const $elements = $(elements);
  const pointerDownEvent = `pointerdown.${eventNamespace}`;
  const touchStartEvent = `touchstart.${eventNamespace}`;

  $elements.off(`${pointerDownEvent} ${touchStartEvent}`).on(pointerDownEvent, function(e) {
    const pointerEvent = e.originalEvent || e;
    if (pointerEvent.pointerType !== 'touch') {
      handler.call(this, e);
      return;
    }

    e.stopPropagation();
    e.stopImmediatePropagation();

    const target = this;
    const ownerDocument = target.ownerDocument;
    const pointerId = pointerEvent.pointerId;
    let longPressTriggered = false;
    const longPressTimer = setTimeout(() => {
      longPressTriggered = true;
    }, 500);

    const cleanup = () => {
      clearTimeout(longPressTimer);
      ownerDocument.removeEventListener('pointerup', finishTouch, true);
      ownerDocument.removeEventListener('pointercancel', finishTouch, true);
      ownerDocument.removeEventListener('contextmenu', markLongPress, true);
    };
    const markLongPress = event => {
      if (target.contains(event.target) || event.target?.contains?.(target)) {
        longPressTriggered = true;
      }
    };
    const finishTouch = event => {
      if (event.pointerId !== pointerId) return;
      cleanup();
      if (event.type === 'pointerup' && !longPressTriggered) {
        event.preventDefault();
        e.currentTarget = target;
        handler.call(target, e);
      }
    };

    ownerDocument.addEventListener('pointerup', finishTouch, true);
    ownerDocument.addEventListener('pointercancel', finishTouch, true);
    ownerDocument.addEventListener('contextmenu', markLongPress, true);
  });
  $elements.off(`click.preventDefault`).on(`click.preventDefault`, function(e) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  });
}

$(function() {
  
  /*Sets up these jquery events as passive so we don't get spam in the console about it from warnings */
  for (const type of ['touchstart', 'touchmove', 'wheel', 'mousewheel']) {
    $.event.special[type] = {
        setup: function (data, namespaces, eventHandle) {
            this.addEventListener(type, eventHandle, { passive: false });
        },
        teardown: function (namespaces, eventHandle) {
            this.removeEventListener(type, eventHandle);
        }
    };
  }

  window.EXPERIMENTAL_SETTINGS = {};
  window.EXTENSION_PATH = $("#extensionpath").attr('data-path');
  window.AVTT_VERSION = $("#avttversion").attr('data-version');
  $("head").append('<link rel="stylesheet" href="https://fonts.googleapis.com/icon?family=Material+Icons"></link>');
  $("head").append('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200" />');
  window.enableNoisyLogs = get_logging_level();
  if (is_encounters_page()) {
    window.DM = true; // the DM plays from the encounters page
    dmAvatarUrl = $('#site-bar').attr('user-avatar') != undefined ? $('#site-bar').attr('user-avatar') : $('.site-bar .user-interactions-profile-img').attr('src') != undefined ? $('.site-bar .user-interactions-profile-img').attr('src') : $('img[class*="avatarImage"]').attr('src');
    dmAvatarUrl = dmAvatarUrl || defaultAvatarUrl;
  } else if (is_campaign_page() && !is_spectator_page()) {
    // The owner of the campaign (the DM) is the only one with private notes on the campaign page
    window.DM = $(".ddb-campaigns-detail-body-dm-notes-private").length === 1;
  } else {
    window.DM = false;
  }
  if(is_spectator_page() || is_encounters_page()) {
    $('body').addClass('encounter-builder-page')
  }
});

class noLogError extends Error{
  constructor(message, options) {
    super(message, options); 
    this.name = "noLogError";
  }
}

const async_sleep = m => new Promise(r => setTimeout(r, m));

const charactersPageRegex = /\/characters\/\d+/;

const tabCommunicationChannel = new BroadcastChannel('aboveVttTabCommunication');

window.isDiscordRelayLeader = true;
const relayedDiscordRollKeys = new Set();
const relayedDiscordChatKeys = new Set();

function init_discord_relay_lock() {
  if(!is_abovevtt_page()) return;
  const gameId = (typeof find_game_id === 'function' && find_game_id()) || 'global';
  const lockName = 'abovevtt_discord_relay_' + gameId;
  if (navigator?.locks?.request) {
    navigator.locks.request(lockName, { ifAvailable: true }, async (lock) => {
      if (lock) {
        window.isDiscordRelayLeader = true;
        await new Promise(() => {});
      } else {
        noisy_log(`Another tab is already the discord relay leader for gameId ${gameId}. This tab will not relay messages to Discord.`);
        window.isDiscordRelayLeader = false;
      }
    }).catch(() => {
      window.isDiscordRelayLeader = true;
    });
  } else {
    window.isDiscordRelayLeader = true;
  }
}

function decode_base64_chat_text(str) {
  if (typeof str !== 'string' || !str.startsWith('base64')) return str;
  const b64 = str.replace(/^base64/, '');
  try {
    if (typeof window.MB?.decode_message_text === 'function') {
      return window.MB.decode_message_text(str);
    }
    if (typeof b64DecodeUnicode === 'function') {
      return b64DecodeUnicode(b64);
    }
    return decodeURIComponent(atob(b64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
  } catch (e) {
    try {
      return atob(b64);
    } catch (e2) {
      return str;
    }
  }
}

function send_discord_webhook_payload(payload, isPrivate) {
  const playerWebhook = get_avtt_setting_value('discordWebhookUrl');
  const dmWebhook = get_avtt_setting_value('discordDmWebhookUrl');
  const mirrorToDm = get_avtt_setting_value('discordDmMirrorPublic') !== false;

  const destinations = [];
  if (isPrivate) {
    if (dmWebhook && typeof dmWebhook === 'string' && dmWebhook.startsWith('https://')) {
      destinations.push(dmWebhook);
    }
  } else {
    if (playerWebhook && typeof playerWebhook === 'string' && playerWebhook.startsWith('https://')) {
      destinations.push(playerWebhook);
    }
    if (mirrorToDm && dmWebhook && typeof dmWebhook === 'string' && dmWebhook.startsWith('https://') && dmWebhook !== playerWebhook) {
      destinations.push(dmWebhook);
    }
  }

  for (const url of destinations) {
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(err => console.debug('[Discord Relay] Error posting webhook:', err));
  }
}

function convert_html_card_to_discord_markdown(html) {
  if (!html) return { title: '', subtitle: '', body: '', mediaUrl: '' };
  const $temp = $('<div>').html(html);

  // Extract media
  const imgEl = $temp.find('img.monster-image, img.magnify, img').first();
  const videoEl = $temp.find('video').first();
  let mediaUrl = imgEl.attr('src') || imgEl.attr('href') || videoEl.attr('src') || videoEl.find('source').attr('src') || '';
  if (mediaUrl && typeof mediaUrl === 'string') {
    if (mediaUrl.startsWith('//')) mediaUrl = 'https:' + mediaUrl;
    if (mediaUrl.startsWith('above-bucket-not-a-url')) mediaUrl = new Promise(async (resolve) => {
      await getAvttStorageUrl(mediaUrl, true).then((url) => {
        resolve(url);
      });
    });
  } else {
    mediaUrl = '';
  }

  // Extract title
  let title = '';
  const titleSelectors = [
    '.ct-sidebar__heading-title',
    '.ct-sidebar__heading',
    '[class*="heading-title"]',
    '.mon-stat-block__name',
    '.tooltip-header',
    'h1',
    'h2',
    'h3'
  ];
  for (const sel of titleSelectors) {
    const el = $temp.find(sel).first();
    if (el.length && el.text().trim()) {
      title = el.text().trim();
      el.remove();
      break;
    }
  }
  if (!title) {
    const featureEl = $temp.find('p > em > strong, p > strong > em, p > strong, div > strong').first();
    if (featureEl.length && featureEl.text().trim()) {
      title = featureEl.text().replace(/[.:\s]+$/, '').trim();
      featureEl.remove();
    }
  }

  // Extract subtitle (e.g. 3rd-level evocation)
  let subtitle = '';
  const subEl = $temp.find('.ct-spell-detail__level-school, .ct-sidebar__header-secondary, [class*="level-school"]').first();
  if (subEl.length && subEl.text().trim()) {
    subtitle = subEl.text().trim();
    subEl.remove();
  }

  // Format property labels (e.g. Casting Time:, Range:)
  $temp.find('[class*="item-label"], [class*="__label"]').each(function() {
    const lbl = $(this).text().trim();
    if (lbl) {
      $(this).replaceWith(`**${lbl}** `);
    }
  });

  // Remove non-content elements
  $temp.find('script, style, button, svg, [class*="styles_button"], .damageButtonsContainer').remove();
  $temp.find('img, video').remove();

  // Links
  $temp.find('a').each(function() {
    const href = $(this).attr('href');
    const text = $(this).text().trim();
    if (href && text && href !== text) {
      $(this).replaceWith(`[${text}](${href})`);
    } else if (href) {
      $(this).replaceWith(href);
    }
  });

  // Headers
  $temp.find('h1, h2, h3, h4').each(function() {
    const text = $(this).text().trim();
    if (text) $(this).replaceWith(`\n**${text}**\n`);
  });

  // Bold & Italic
  $temp.find('strong, b').each(function() {
    const t = $(this).text().trim();
    if (t) $(this).replaceWith(`**${t}**`);
  });
  $temp.find('em, i').each(function() {
    const t = $(this).text().trim();
    if (t) $(this).replaceWith(`*${t}*`);
  });

  // List items
  $temp.find('li').each(function() {
    const t = $(this).text().trim();
    if (t) $(this).replaceWith(`\n• ${t}`);
  });

  // Paragraphs and line breaks
  $temp.find('br').replaceWith('\n');
  $temp.find('p, div, tr').each(function() {
    $(this).prepend('\n').append('\n');
  });

  let body = ($temp.text() || '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();

  return { title, subtitle, body, mediaUrl };
}

function relay_chat_to_discord(msg) {
  if (!window.DM || !window.isDiscordRelayLeader) return;
  if (typeof get_avtt_setting_value !== 'function') return;
  if (get_avtt_setting_value('discordRelayChat') === false) return;

  const data = msg.data || {};
  const inj = data.injected_data || msg;
  const isWhisper = Boolean(
    inj.whisper || 
    inj.whisper_to || 
    inj.is_whisper || 
    inj.sendToOverride === 'DungeonMaster' || 
    inj.sendToOverride === 'DM' || 
    inj.sendToOverride === 'Self' ||
    msg.messageScope === 'userId' || 
    data.context?.messageScope === 'userId' || 
    data.sendTo === 'self' || 
    data.sendTo === 'dungeonmaster'
  );

  const rollId = data.rollId || msg.id;
  const chatId = rollId || inj.chat_id || (inj.player + '_' + (inj.text || '').slice(0, 80));
  const dedupeKey = `${chatId}_${isWhisper ? 'priv' : 'pub'}`;
  if (relayedDiscordChatKeys.has(dedupeKey) || (rollId && relayedDiscordRollKeys.has(dedupeKey))) {
    return;
  }
  relayedDiscordChatKeys.add(dedupeKey);
  if (relayedDiscordChatKeys.size > 200) {
    const first = relayedDiscordChatKeys.values().next().value;
    relayedDiscordChatKeys.delete(first);
  }

  const player = inj.player || data.player_name || 'AboveVTT';
  let avatar = inj.img || data.player_img || data.avatarUrl || data.context?.avatarUrl;
  if (avatar && typeof avatar === 'string' && !avatar.startsWith('above-bucket-not-a-url')) {
    if (avatar.startsWith('//')) avatar = 'https:' + avatar;
  } else if (avatar && typeof avatar === 'string' && avatar.startsWith('above-bucket-not-a-url')) {
    avatar = new Promise(async (resolve) => {
      await getAvttStorageUrl(avatar, true).then((url) => {
        resolve(url);
      });
    });
  } else {
    avatar = null;
  }

  let rawText = decode_base64_chat_text(inj.text || '');

  // 1. Check if this is an injected roll card (e.g. Disabled DDB dice roll)
  const isRollCard = Boolean(
    inj.disableDDBDice || 
    (typeof rawText === 'string' && rawText.includes('abovevtt-roll-container')) || 
    (inj.rollTitle && inj.result !== undefined && typeof rawText === 'string' && rawText.includes('tss-'))
  );

  if (isRollCard) {
    if (get_avtt_setting_value('discordRelayRolls') === false) return;

    const $rollDiv = $('<div>').html(rawText);
    const container = $rollDiv.find('.abovevtt-roll-container');

    const rollTitle = inj.rollTitle || $rollDiv.find('.aboveDiceOutput').text().trim() || 'Dice Roll';
    const rollType = inj.rollType || $rollDiv.find('[class*="abovevtt-roll-"]').text().trim() || 'Roll';
    const total = inj.result !== undefined ? inj.result : ($rollDiv.find('.aboveDiceTotal').text().trim() || '0');

    let breakdown = '';
    const titleAttr = container.attr('title') || '';
    if (titleAttr) {
      const parts = titleAttr.split(/<br\s*\/?>/i);
      const formula = parts[0]?.trim();
      const calc = parts[1]?.trim();
      if (calc && calc !== String(total)) {
        breakdown = calc;
      } else if (formula && formula !== String(total)) {
        breakdown = formula;
      }
    }

    const isCrit = container.hasClass('crit-success') || (breakdown && breakdown.includes('(20)'));
    const isFumble = container.hasClass('crit-fail') || (breakdown && breakdown.includes('(1)'));
    const damageType = inj.damageType;
    const spellSave = inj.spellSave || $rollDiv.find('.custom-spell-save-text').text().trim();

    let color = isWhisper ? 0x9B59B6 : 0x5865F2;
    if (isCrit) color = 0x2ECC71;
    if (isFumble) color = 0xE74C3C;

    let titlePrefix = isWhisper ? '🔒 [Secret DM Roll] ' : '';
    let rollDesc = `**${damageType ? `${damageType} ` : ''}${rollType}:** ${total}`;
    if (breakdown) {
      rollDesc += ` \`[${breakdown}]\``;
    }
    if (spellSave) {
      rollDesc += `\n*${spellSave}*`;
    }

    const embed = {
      title: `${titlePrefix}${rollTitle}`,
      description: rollDesc,
      color: color,
      footer: { text: isWhisper ? 'AboveVTT DM Game Log' : 'AboveVTT Game Log' }
    };
    if (player) {
      embed.author = { name: player };
      if (avatar) embed.author.icon_url = avatar;
    }
    if (avatar) {
      embed.thumbnail = { url: avatar };
    }

    const payload = {
      username: player,
      embeds: [embed]
    };
    if (avatar) payload.avatar_url = avatar;

    send_discord_webhook_payload(payload, isWhisper);
    return;
  }

  // 2. Check if this is a rich card, send to gamelog, or image
  const isCardOrMedia = Boolean(
    (typeof inj.text === 'string' && inj.text.startsWith('base64')) ||
    (typeof rawText === 'string' && (
      rawText.includes('<img') ||
      rawText.includes('<video') ||
      rawText.includes('ct-sidebar') ||
      rawText.includes('ddbc-html-content') ||
      rawText.includes('mon-stat-block') ||
      rawText.includes('tooltip') ||
      rawText.includes('<table') ||
      rawText.includes('<h1>') ||
      rawText.includes('<h2>') ||
      rawText.includes('<h3>')
    ))
  );

  if (isCardOrMedia) {
    const card = convert_html_card_to_discord_markdown(rawText);
    let cardTitle = card.title;
    if (!cardTitle) {
      cardTitle = card.mediaUrl ? (player ? `${player}` : 'Shared Image') : (inj.action || 'AboveVTT Game Log');
    }
    let titlePrefix = isWhisper ? '🔒 ' : '';
    let fullTitle = `${titlePrefix}${cardTitle}`;
    if (fullTitle.length > 250) fullTitle = fullTitle.slice(0, 247) + '...';

    let description = '';
    if (card.subtitle) {
      description += `*${card.subtitle}*\n\n`;
    }
    if (card.body) {
      description += card.body;
    }
    if (description.length > 4000) {
      description = description.slice(0, 3997) + '...';
    }

    if (!description && !card.mediaUrl) {
      return; // Nothing to post
    }

    const embed = {
      title: fullTitle,
      color: isWhisper ? 0x9B59B6 : 0x5865F2,
      footer: { text: isWhisper ? 'AboveVTT DM Game Log' : 'AboveVTT Game Log' }
    };
    if (description) embed.description = description;
    if (card.mediaUrl) embed.image = { url: card.mediaUrl };
    if (player) {
      embed.author = { name: player };
      if (avatar) embed.author.icon_url = avatar;
    }
    if (avatar && !card.mediaUrl) {
      embed.thumbnail = { url: avatar };
    }

    const payload = {
      username: player,
      embeds: [embed]
    };
    if (avatar) payload.avatar_url = avatar;

    send_discord_webhook_payload(payload, isWhisper);
    return;
  }

  // 3. Simple Chat Message
  const $simpleDiv = $('<div>').html(rawText);
  $simpleDiv.find('[class*="whisper"], span:has(> b:contains("To:"))').remove();
  let cleanText = ($simpleDiv.text() || '').trim();
  cleanText = cleanText.replace(/^To:\s*[^\s]+\s*/i, '');
  if (!cleanText) return;

  if (cleanText.length > 1950) {
    cleanText = cleanText.slice(0, 1947) + '...';
  }

  const payload = {
    username: player,
    content: isWhisper ? `🔒 *[Whisper to ${inj.whisper || 'DM'}]* ${cleanText}` : cleanText
  };
  if (avatar) payload.avatar_url = avatar;

  send_discord_webhook_payload(payload, isWhisper);
}

async function relay_roll_to_discord(msg) {
  if (!window.DM || !window.isDiscordRelayLeader) return;
  if (typeof get_avtt_setting_value !== 'function') return;
  if (get_avtt_setting_value('discordRelayRolls') === false) return;

  const data = msg.data || {};
  const context = data.context || {};
  const actor = context.name || data.characterName || 'Character';
  const action = data.action || 'Dice Roll';

  // Determine if roll is private / secret (Self roll or sent to DM)
  // If messageScope is 'gameId' or sendTo is 'everyone', it is explicitly public (e.g. standard roll or revealed via Send To Everyone)
  const isPrivate = (msg.messageScope === 'gameId' || context.messageScope === 'gameId' || data.sendTo === 'everyone') ? false :
                    (msg.messageScope === 'userId' || 
                     context.messageScope === 'userId' || 
                     data.sendTo === 'self' || 
                     data.sendTo === 'dungeonmaster');

  const rollId = data.rollId || msg.id;
  const dedupeKey = rollId ? `${rollId}_${isPrivate ? 'priv' : 'pub'}` : null;
  if (dedupeKey && relayedDiscordRollKeys.has(dedupeKey)) {
    return;
  }
  if (dedupeKey) {
    relayedDiscordRollKeys.add(dedupeKey);
    if (relayedDiscordRollKeys.size > 200) {
      const first = relayedDiscordRollKeys.values().next().value;
      relayedDiscordRollKeys.delete(first);
    }
  }

  const rolls = data.rolls || [];
  if (!rolls.length) return;

  const parts = [];
  let isCrit = false;
  let isFumble = false;

  for (const r of rolls) {
    let resStr = '';
    if (r.result?.total !== undefined) {
      resStr = `${r.result.total}`;
      if (r.result.text && String(r.result.text) !== String(r.result.total)) {
        resStr += ` \`[${r.result.text}]\``;
      }
    } else if (r.total !== undefined) {
      resStr = `${r.total}`;
    }
    if (r.diceNotationStr === '1d20' || (r.rollType && r.rollType.includes('hit'))) {
      if (r.result?.total === 20 || (r.result?.text && String(r.result.text).includes('(20)'))) isCrit = true;
      if (r.result?.total === 1 || (r.result?.text && String(r.result.text).includes('(1)'))) isFumble = true;
    }
    parts.push(`**${r.rollType || 'Roll'}:** ${resStr}`);
  }

  let color = isPrivate ? 0x9B59B6 : 0x5865F2; // Purple for private DM roll, Blurple for public
  if (isCrit) color = 0x2ECC71; // Green
  if (isFumble) color = 0xE74C3C; // Red

  let avatar = context.avatarUrl || data.avatarUrl;
  if (avatar && typeof avatar === 'string' && !avatar.startsWith('above-bucket-not-a-url')) {
    if (avatar.startsWith('//')) avatar = 'https:' + avatar;
  } else if(avatar.startsWith('above-bucket-not-a-url')) {
    avatar = await getAvttStorageUrl(avatar, true);
  }else {
    avatar = null;
  }

  let titlePrefix = '';
  if (isPrivate) {
    titlePrefix = '🔒 [Secret DM Roll] ';
  } else if (msg.isRevealed) {
    titlePrefix = '📢 [Revealed] ';
  }

  const embed = {
    title: `${titlePrefix}${action}`,
    description: parts.join('\n'),
    color: color,
    footer: { text: isPrivate ? 'AboveVTT DM Game Log' : (msg.isRevealed ? 'AboveVTT Revealed Roll' : 'AboveVTT Game Log') }
  };

  if (actor) {
    embed.author = { name: actor };
    if (avatar) embed.author.icon_url = avatar;
  }
  if (avatar) {
    embed.thumbnail = { url: avatar };
  }

  const payload = {
    username: actor,
    embeds: [embed]
  };
  if (avatar) {
    payload.avatar_url = avatar;
  }

  // Routing: Secret rolls ONLY go to DM channel, public rolls go to player channel
  send_discord_webhook_payload(payload, isPrivate);
}

function isIOS() {
  return (/iPad|iPhone|iPod/.test(navigator.userAgent) || 
	  (navigator?.platform === 'MacIntel' && navigator?.maxTouchPoints > 1));
}
function isMac() {
  return (navigator?.userAgentData?.platform || navigator?.platform)?.toLowerCase()?.includes("mac");
}
function getModKeyName() {
  return isMac() ? "&#8984;" : "CTRL";
}
function getCtrlKeyName() {
  return isMac() ? "&#8963;" : "CTRL";
}
function getAltKeyName() {
  return isMac() ? "&#8984;" : "ALT";
}
function getShiftKeyName() {
  return isMac() ? "&#8679;" : "SHIFT";
}



function mydebounce(func, timeout = 800){  
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => { func.apply(this, args); }, timeout);
  };
}

function throttle(func, wait, option = {leading: true, trailing: true}) {
  let waiting = false;
  let lastArgs = null;
  return function wrapper(...args) {
    if(!waiting) {
      waiting = true;
      const startWaitingPeriod = () => setTimeout(() => {
        if(option.trailing && lastArgs) {
          func.apply(this, lastArgs);
          lastArgs = null;
          startWaitingPeriod();
        }
        else {
          waiting = false;
        }
      }, wait);
      if(option.leading) {
        func.apply(this, args);
      } else {
        lastArgs = args; // if not leading, treat like another any other function call during the waiting period
      }
      startWaitingPeriod();
    }
    else {
      lastArgs = args; 
    }
  }
}
/**
 * Generates a random uuid string.
 * @returns String
 */
function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    let r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}
/**
 * Add .notification and .highlight-gamelog classes to #switch_gamelog.
 */
function notify_gamelog() {
  if (window.color) {
    $("#switch_gamelog").css("--player-border-color", window.color);
  }
  if (!$("#switch_gamelog").hasClass("selected-tab")) {
    if ($("#switch_gamelog").hasClass("notification")) {
      $("#switch_gamelog").removeClass("notification");
      setTimeout(function() {
        $("#switch_gamelog").addClass("notification");
      }, 400);
    } else {
      $("#switch_gamelog").addClass("notification");
    }
  }

  if ($(".GameLog_GameLog__2z_HZ").scrollTop() < 0) {
    $(".GameLog_GameLog__2z_HZ").addClass("highlight-gamelog");
  }
}
function startup_step(stepDescription) {
  console.log(`startup_step ${stepDescription}`);
  $("#loading-overlay-beholder > .sidebar-panel-loading-indicator > .loading-status-indicator__subtext").text(stepDescription);
}

/// builds and returns the loading indicator that covers the iframe
function build_combat_tracker_loading_indicator(subtext = "One moment while we fetch this monster stat block") {
  let loadingIndicator = $(`
		<div class="sidebar-panel-loading-indicator">
			<svg class="beholder-dm-screen loading-status-indicator__svg animate" viewBox="0 0 285 176" fill="none" xmlns="http://www.w3.org/2000/svg" style="overflow:overlay;margin-top:100px;width:100%;position:relative;padding:0 10%;">
      <defs>
      <path id="beholder-eye-move-path" d="M0 0 a 15 5 0 0 0 15 0 a 15 5 0 0 1 -15 0 z"></path>
      <clipPath id="beholder-eye-socket-clip-path">
      <path id="eye-socket" fill-rule="evenodd" clip-rule="evenodd" d="M145.5 76c-8.562 0-15.5-7.027-15.5-15.694 0-8.663 6.938-1.575 15.5-1.575 8.562 0 15.5-7.088 15.5 1.575C161 68.973 154.062 76 145.5 76z"></path>
      </clipPath>
      </defs>
      <g class="beholder-dm-screen__beholder">
      <path fill-rule="evenodd" clip-rule="evenodd" d="M145.313 77.36c-10.2 0-18.466-8.27-18.466-18.47 0-10.197 8.266-1.855 18.466-1.855 10.199 0 18.465-8.342 18.465 1.855 0 10.2-8.266 18.47-18.465 18.47m59.557 4.296l-.083-.057c-.704-.5-1.367-1.03-1.965-1.59a12.643 12.643 0 0 1-1.57-1.801c-.909-1.268-1.51-2.653-1.859-4.175-.355-1.521-.461-3.179-.442-4.977.007-.897.049-1.835.087-2.827.038-.995.079-2.032.053-3.194-.031-1.158-.11-2.445-.519-3.97a10.494 10.494 0 0 0-1.014-2.43 8.978 8.978 0 0 0-1.938-2.32 9.64 9.64 0 0 0-2.468-1.54l-.314-.137-.299-.114-.609-.212c-.382-.105-.787-.227-1.151-.298-1.495-.315-2.819-.383-4.065-.39-1.248-.004-2.407.087-3.534.2a56.971 56.971 0 0 0-3.18.44c-6.271.646-12.648 1.559-13.689-.837-1.079-2.487-3.35-8.058 3.115-12.19 4.076.154 8.141.347 12.179.62 1.461.098 2.914.212 4.36.34-4.614.924-9.314 1.7-14.019 2.43h-.015a2.845 2.845 0 0 0-2.388 3.066 2.84 2.84 0 0 0 3.088 2.574c5.125-.462 10.25-.973 15.416-1.696 2.592-.378 5.17-.776 7.88-1.42a29.7 29.7 0 0 0 2.108-.59c.181-.06.363-.117.56-.193.197-.072.378-.136.594-.227.208-.09.405-.17.643-.291l.345-.174.394-.235c.064-.042.124-.076.196-.125l.235-.174.235-.174.117-.099.148-.136c.098-.094.189-.189.283-.287l.137-.152a3.44 3.44 0 0 0 .166-.22c.114-.154.224-.317.318-.484l.072-.125.038-.064.042-.09a5.06 5.06 0 0 0 .367-1.154c.045-.308.06-.63.045-.944a4.322 4.322 0 0 0-.042-.458 5.19 5.19 0 0 0-.386-1.207 5.356 5.356 0 0 0-.499-.799l-.091-.117-.072-.083a5.828 5.828 0 0 0-.303-.318l-.155-.151-.083-.076-.057-.05a9.998 9.998 0 0 0-.503-.382c-.152-.102-.28-.178-.424-.265l-.205-.124-.181-.091-.36-.186a18.713 18.713 0 0 0-.643-.28l-.591-.23c-1.521-.538-2.853-.856-4.197-1.159a83.606 83.606 0 0 0-3.951-.772c-2.604-.45-5.185-.829-7.763-1.166-4.273-.564-8.531-1.029-12.785-1.46 0-.004-.004-.004-.004-.004a38.55 38.55 0 0 0-4.81-3.1v-.004c.397-.223.965-.424 1.688-.549 1.135-.208 2.551-.242 4.05-.185 3.024.11 6.366.59 10.022.662 1.832.02 3.781-.056 5.84-.56a12.415 12.415 0 0 0 3.081-1.188 10.429 10.429 0 0 0 2.702-2.135 2.841 2.841 0 0 0-3.774-4.205l-.208.152c-.825.594-1.76.87-2.956.942-1.188.068-2.566-.09-4.004-.367-2.907-.553-6.003-1.556-9.5-2.32-1.763-.371-3.644-.7-5.802-.73a16.984 16.984 0 0 0-3.455.298 13.236 13.236 0 0 0-3.774 1.333 13.065 13.065 0 0 0-3.376 2.615 14.67 14.67 0 0 0-1.646 2.154h-.004a41.49 41.49 0 0 0-8.436-.863c-1.518 0-3.017.079-4.489.238-1.79-1.563-3.444-3.198-4.833-4.913a21.527 21.527 0 0 1-1.4-1.903 15.588 15.588 0 0 1-1.094-1.893c-.606-1.241-.905-2.422-.893-3.22a3.38 3.38 0 0 1 .038-.55c.034-.155.06-.31.121-.446.106-.273.276-.534.571-.776.579-.496 1.681-.81 2.884-.689 1.207.114 2.487.629 3.615 1.476 1.135.848 2.111 2.044 2.868 3.444l.038.076a2.848 2.848 0 0 0 3.471 1.329 2.843 2.843 0 0 0 1.714-3.641c-.768-2.135-1.96-4.235-3.675-6.003-1.71-1.76-3.924-3.18-6.502-3.872a12.604 12.604 0 0 0-4.076-.416 11.248 11.248 0 0 0-4.284 1.128 10.405 10.405 0 0 0-3.702 3.054c-.499.655-.901 1.37-1.237 2.104-.318.73-.568 1.488-.731 2.237-.337 1.503-.356 2.96-.238 4.315.125 1.362.405 2.63.764 3.822.36 1.196.803 2.317 1.298 3.373a31.9 31.9 0 0 0 1.605 3.043c.458.768.935 1.506 1.427 2.233h-.004a39.13 39.13 0 0 0-4.515 2.384c-3.111-.344-6.2-.76-9.242-1.294-2.033-.364-4.043-.769-6.007-1.26-1.96-.485-3.876-1.045-5.662-1.726a24.74 24.74 0 0 1-2.528-1.102c-.772-.393-1.48-.829-1.987-1.234a4.916 4.916 0 0 1-.56-.507c-.02-.015-.03-.03-.046-.045.288-.28.761-.621 1.314-.905.719-.382 1.566-.711 2.456-.984 1.79-.556 3.762-.9 5.76-1.098l.046-.007a2.843 2.843 0 0 0 2.547-2.805 2.846 2.846 0 0 0-2.824-2.868c-2.301-.02-4.628.11-7.028.567-1.2.231-2.418.538-3.671 1.022-.628.246-1.26.526-1.911.901a10.12 10.12 0 0 0-1.96 1.446c-.648.62-1.307 1.438-1.757 2.524-.114.261-.197.56-.284.844a7.996 7.996 0 0 0-.166.909c-.061.609-.05 1.237.049 1.809.189 1.162.632 2.12 1.109 2.891a11.265 11.265 0 0 0 1.529 1.942c1.056 1.082 2.127 1.88 3.194 2.6a33.287 33.287 0 0 0 3.21 1.855c2.142 1.093 4.284 1.979 6.434 2.774a98.121 98.121 0 0 0 6.464 2.112c.511.147 1.018.291 1.529.435a36.8 36.8 0 0 0-4.458 7.089v.004c-1.908-2.014-3.876-3.997-6.022-5.931a52.386 52.386 0 0 0-3.471-2.888 31.347 31.347 0 0 0-2.028-1.408 17.575 17.575 0 0 0-2.574-1.378 11.177 11.177 0 0 0-1.888-.616c-.761-.16-1.73-.31-3.02-.107a6.543 6.543 0 0 0-1.007.254 6.508 6.508 0 0 0-2.79 1.84 6.7 6.7 0 0 0-.594.783c-.083.129-.174.269-.238.39a7.248 7.248 0 0 0-.681 1.692 9.383 9.383 0 0 0-.3 2.02c-.022.584 0 1.09.038 1.568.084.953.231 1.786.401 2.577l.39 1.764c.027.14.065.268.087.408l.057.428.121.855.065.428.033.443.072.886c.061.586.061 1.196.076 1.801.05 2.426-.11 4.92-.435 7.407a50.6 50.6 0 0 1-1.503 7.35c-.17.594-.367 1.17-.548 1.76a55.283 55.283 0 0 1-.632 1.684l-.352.791c-.061.129-.114.276-.178.39l-.193.356-.186.355c-.064.121-.129.246-.193.326-.129.185-.257.375-.378.575l-.303.485a2.813 2.813 0 0 0 4.462 3.387c.295-.322.59-.655.878-.988.155-.17.265-.333.382-.496l.349-.488.344-.492c.117-.166.2-.325.303-.492l.583-.98a53.92 53.92 0 0 0 1.018-1.964c.295-.659.61-1.321.89-1.984a58.231 58.231 0 0 0 2.69-8.114 58.405 58.405 0 0 0 1.51-8.493c.068-.73.152-1.454.167-2.203l.045-1.12.02-.56-.012-.568-.004-.205c.167.186.333.371.496.557 1.608 1.84 3.179 3.838 4.708 5.889a181.94 181.94 0 0 1 4.481 6.328c.14.2.311.428.477.617.284.33.594.62.924.874 0 .216.003.424.015.636-2.661 2.861-5.265 5.821-7.748 9.034-1.567 2.06-3.096 4.19-4.485 6.715-.685 1.267-1.347 2.645-1.854 4.363-.246.879-.454 1.851-.496 3.02l-.007.44.022.473c.012.159.02.314.038.477.023.166.05.337.076.503.113.666.333 1.385.65 2.07.16.337.356.67.557.992.212.299.44.613.681.878a8.075 8.075 0 0 0 1.54 1.328c1.05.697 2.04 1.06 2.938 1.31 1.79.466 3.292.519 4.723.507 2.842-.053 5.367-.48 7.853-.98 4.943-1.022 9.618-2.434 14.243-3.948a2.845 2.845 0 0 0 1.911-3.236 2.842 2.842 0 0 0-3.323-2.267h-.015c-4.648.878-9.322 1.635-13.864 1.965-2.252.155-4.511.208-6.46-.027a10.954 10.954 0 0 1-1.685-.322c.004-.015.012-.026.015-.037.133-.273.322-.606.534-.954.235-.36.477-.73.768-1.117 1.14-1.548 2.619-3.164 4.183-4.723a83.551 83.551 0 0 1 2.585-2.468 35.897 35.897 0 0 0 2.312 4.16c.125.2.261.405.397.602 3.747-.413 7.415-1.06 10.356-1.617l.037-.007a7.47 7.47 0 0 1 8.702 5.957 7.491 7.491 0 0 1-4.724 8.38C132.172 94.372 138.542 96 145.313 96c20.358 0 37.087-14.708 38.994-33.514.193-.05.386-.098.576-.144a23.261 23.261 0 0 1 2.354-.458c.726-.102 1.393-.14 1.847-.125.125-.004.193.015.299.012.03.003.064.007.098.007h.053c.008.004.015.004.027.004.106 0 .094-.019.09-.068-.007-.05-.022-.125.019-.117.038.007.125.083.216.26.087.19.186.443.269.761.079.33.159.69.219 1.102.129.806.216 1.745.307 2.725.091.984.178 2.02.306 3.1.262 2.138.682 4.435 1.533 6.683.837 2.245 2.154 4.406 3.812 6.15.825.871 1.725 1.655 2.66 2.336.943.677 1.919 1.26 2.911 1.782a2.848 2.848 0 0 0 3.641-.874 2.848 2.848 0 0 0-.674-3.966" fill="#0398F3">
      </path>
      <g clip-path="url(#beholder-eye-socket-clip-path)">
      <circle cx="137.5" cy="60" r="7" fill="#1B9AF0">
      <animateMotion dur="2.3s" repeatCount="indefinite">
      <mpath xlink:href="#beholder-eye-move-path"></mpath>
      </animateMotion>
      </circle>
      </g>
      </g>
      <g class="beholder-dm-screen__screen">
      <path fill="#3c1e00ff" stroke="#3b3b3bff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M76 76h136v97H76z"></path>
      <path d="M218 170.926V74.282l64-35.208v96.644l-64 35.208zM70 171.026V74.318L3 38.974v96.708l67 35.344z" fill="#3c1e00ff" stroke="#3b3b3bff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path>
      </g>
      </svg>
			<div class="loading-status-indicator__subtext">${subtext}</div>
		</div>
	`);
  loadingIndicator.css({
    "display": "block",
    "position": "absolute",
    "height": "100%",
    "width": "100%",
    "top": "0px",
    "left": "0px",
    "z-index": 100000,
    "background": "rgb(235, 241, 245)"
  });
  return loadingIndicator.clone();
}


function update_dice_badge(diceElement, count) {
  const $diceElement = $(diceElement);
  const $badge = $diceElement.parent().find('.dice-badge');

  if (count === 0) {
    $diceElement.removeAttr('data-count');
    $badge.remove();
    return;
  }

  $diceElement.attr('data-count', count);
  if ($badge.length > 0) {
    $badge.text(count);
  } else {
    $diceElement.parent().append(`<span class="dice-badge">${count}</span>`);
  }
}

function get_selected_dice() {
  return $('.dice-roller > div img[data-count]');
}

function sync_roll_mod_visibility() {
  const $selectedDice = get_selected_dice();
  const $modContainer = $('.roll-mod-container');

  if ($selectedDice.length > 0) {
    if (!$modContainer.hasClass('show')) {
      $modContainer.addClass('show');
      $modContainer.find('input').val(0);
    }
  } else {
    $modContainer.removeClass('show');
  }
}

function clear_selected_dice() {
  const $selectedDice = get_selected_dice();
  $selectedDice.removeAttr('data-count');
  $('.dice-roller > div .dice-badge').remove();
  $('.roll-mod-container').removeClass('show');
}

function get_active_worker_keys() {
  if(typeof window.ActiveWorkers === 'undefined' || window.ActiveWorkers === null) {
    console.warn("Dice workers called before initialization. If happening during load most likely other players rolls.");
    return [];
  }
  return Object.keys(window.ActiveWorkers);
}

/**
 * Add Dice buttons into sidebar.
 *
 * We add dice buttons and an input for chatting in the gamelog.
 * This does that injection on initial load as well as any time the character sheet re-adds the gamelog to the sidebar.
 * See `monitor_character_sidebar_changes` for more details on sidebar changes.
 * @returns
 */
function inject_chat_buttons() {
  const gameLog = $(".glc-game-log");
  if (gameLog.find("#chat-text").length > 0) {
    // make sure we only ever inject these once. This gets called a lot on the character sheet which is intentional, but just in case we accidentally call it too many times, let's log it, and return
    return;
  }
  const chatTextWrapper = $(`<div class='chat-text-wrapper sidebar-hover-text' data-hover="Dice Rolling Format: /cmd diceNotation action  
    '/r 1d20'
    '/roll 1d4 punch:bludgeoning damage'
    '/hit 2d20kh1+2 longsword'
    '/dmg 1d8-2 longsword:slashing'
    '/dmg 8d6 Fireball:Fire:Dex 14'
    '/save 2d20kl1 DEX'
    '/skill 1d20+1d4 Thieves' Tools + Guidance'
    '/heal 1d4+WIS Healing Word'
Roll Modifiers:
    Advantage: 2d20kh1 (keep highest)
    Disadvantage: 2d20kl1 (keep lowest)
    Min: 2d6min3 (minimum 3)
    Reroll: 2d6ro<2 (reroll <2, Can also use = or <=)
    Exploding Dice: 
      • 2d6! (max rolls add a die)
      • 2d6!>4 (if greater than 4)
      • 2d6!3 (adds up 3 dice)   
      • 2d6!3>4 (adds up 3 dice when > 4)
    Dice Groups: 
      • {2d6, 2d6}kh1 (keeps higher of each 
        grouped expressions)
      • {2d6+4, 1d4, 1d8}!3
        Will explode for any of the grouped 
        expressions. Max number of dice applies 
        across all grouped expressions. Targets
        largest die type first.
      • Other modifiers can be applied to groups
        or they can be used to just group results
Other Commands:
    '/w [playername] a whisper to playername'
    '/dm for a shortcut to whisper THE DM'
    '/timer Timer Title 5:00' or '/timer 5:00'"><input id='chat-text' autocomplete="off" placeholder='Chat, /r 1d20+4..'></div>`
  );
  const diceRoller = $(`
    <div class="dice-roller">
      <div>
        <img title="d4" alt="d4" height="40px" src="${window.EXTENSION_PATH + "assets/dice/d4.svg"}"/>
      </div>
      <div>
        <img title="d6" alt="d6" height="40px" src="${window.EXTENSION_PATH + "assets/dice/d6.png"}"/>
      </div>
      <div>
        <img title="d8" alt="d8" height="40px" src="${window.EXTENSION_PATH + "assets/dice/d8.svg"}"/>
      </div>
      <div>
        <img title="d10" alt="d10" height="40px" src="${window.EXTENSION_PATH + "assets/dice/d10.svg"}"/>
      </div>
      <div>
        <img title="d100" alt="d100" height="40px" src="${window.EXTENSION_PATH + "assets/dice/d100.png"}"/>
      </div>
      <div>
        <img title="d12" alt="d12" height="40px" src="${window.EXTENSION_PATH + "assets/dice/d12.svg"}"/>
      </div>
      <div>
        <img title="d20" alt="d20" height="40px" src="${window.EXTENSION_PATH + "assets/dice/d20.svg"}"/>
      </div>
    </div>
    
  `)  

  const clearDice = $(`<div class="clear-dice">Clear Dice</div>`);
  clearDice.off('pointerdown.diceClear touchstart.diceClear').on('pointerdown.diceClear touchstart.diceClear', function(e) {
    e.preventDefault();
    if(window.ActiveWorkers){
      get_active_worker_keys().forEach(key => {
        if(key.includes('dice')){
          window.ActiveWorkers[key].postMessage({
              type: "resetStore",
          });
        }
      });
    }
  });
  const languageSelect= $(`<select id='chat-language'></select>`)
  const ignoredLanguages = ['All'];

  const knownLanguages = get_my_known_languages();
  for (const language of window.ddbConfigJson.languages) {
    if (ignoredLanguages.includes(language.name))
      continue;
    if (!window.DM && !knownLanguages.includes(language.name))
      continue;
    const option = $(`<option value='${language.id}'>${language.name}</option>`)
    languageSelect.append(option);
  }

  gameLog.append(chatTextWrapper, languageSelect, diceRoller, clearDice);

  $(".dice-roller > div img").on("click", async function(e) {
    const $this = $(this);
    const dataCount = $this.attr("data-count");
    const nextCount = dataCount === undefined ? 1 : parseInt(dataCount) + 1;

    update_dice_badge($this, nextCount);
    sync_roll_mod_visibility();
  });

  if(!window.DM && !is_spectator_page()){
    if(window.rollButtonObserver)
      window.rollButtonObserver.disconnect();
    window.rollButtonObserver = new MutationObserver(function() {
      // Any time the DDB dice buttons change state, we want to synchronize our dice buttons to match theirs.
      if ($("[class*='AnchoredPopover_wrapper']").length>0 && window.diceRoller?.getWaitingForRoll())
        return;
      
      $("[class*='AnchoredPopover_wrapper'] button[id^='d']").each(function () {
        let dieSize = this.id;
        let ourDiceElement = $(`.dice-roller > div img[alt='${dieSize}']`);
        let diceCountElement = $(this).attr('data-quantity');
        ourDiceElement.parent().find("span").remove();
        if (diceCountElement == undefined) {
          ourDiceElement.removeAttr("data-count");
        } else {
          let diceCount = parseInt(diceCountElement);
          ourDiceElement.attr("data-count", diceCount);
          ourDiceElement.parent().append(`<span class="dice-badge">${diceCount}</span>`);
        }
      })
      if ($("[class*='AnchoredPopover_wrapper']").length>0 && $("[class*='AnchoredPopover_wrapper'] button[id^='d']").length == 0){
        $('.dice-roller .dice-badge').remove();
      }

      // make sure our roll button is shown/hidden after all animations have completed
      setTimeout(function() {
        if ($(".dice-toolbar").hasClass("rollable") || $("[class*='DiceContainer_customDiceRollOpen']").length > 0) {
          if(!$(".roll-mod-container").hasClass('show')){
            $(".roll-mod-container").addClass("show");
            $(".roll-mod-container").find('input').val(0);
          }
        } else {
          $(".roll-mod-container").removeClass("show");
        }
      }, 0);  
    });
    

    if(window.watchForDicePanel)
      window.watchForDicePanel.disconnect();
    window.watchForDicePanel = new MutationObserver((mutations) => {
    mutations.every(async (mutation) => {
        if (!mutation.addedNodes) return

        for (let i = 0; i < mutation.addedNodes.length; i++) {
          // do things to your newly added nodes here
          let node = mutation.addedNodes[i]
          if ((node.className == 'dice-rolling-panel' || $('.dice-rolling-panel').length>0)){
            const mutation_target = $(".dice-toolbar__dropdown, [class*='AnchoredPopover_wrapper']")[0];
            const mutation_config = { attributes: true, childList: true, characterData: true, subtree: true };
            window.rollButtonObserver.observe(mutation_target, mutation_config);
            window.watchForDicePanel.disconnect();
            return false;
          }
        }
        return true // must return true if doesn't break
      })
    });
    watchForDicePanel.observe(document.body, {childList: true, subtree: true, attributes: false, characterData: false});
  }


  if (window.sendToDefaultObserver)
    window.sendToDefaultObserver.disconnect();
  window.sendToDefaultObserver = new MutationObserver(function() {
    localStorage.setItem(`${window.gameId != undefined ? window.gameId : window.myUser}-sendToDefault`, gamelog_send_to_text());
  })

  if (window.diceResultsObserver)
    window.diceResultsObserver.disconnect();
  window.diceResultsObserver = new MutationObserver(function (mutations) {
    mutations.every((mutation) => {
      const added = $(mutation.addedNodes);
      const notationNode = added.is('[class*="-Line-Notation"]') ? added : added.find('[class*="-Line-Notation"]');
      if (notationNode.length > 0 && notationNode.closest("[data-avtt-expression]").length > 0) {
        replace_gamelog_message_expressions(notationNode.closest("[data-avtt-expression]"));
        return false;
      }
      return true;
    });
  });

   let diceObserverInitialized = false;
  let sendToObserverInitialized = false;

  if (window.gamelogObserver)
    window.gamelogObserver.disconnect();

  const initGamelogObservers = () => {
    if ($(".glc-game-log").length > 0 && !diceObserverInitialized) {
      const results_mutation_target = $(".glc-game-log")[0];
      const results_mutation_config = { attributes: false, childList: true, characterData: false, subtree: true };
      window.diceResultsObserver.observe(results_mutation_target, results_mutation_config);
      diceObserverInitialized = true;
    }
    if ($(".glc-game-log [class*='-SendToLabel'] ~ button").length > 0 && !sendToObserverInitialized) {
      const sendto_mutation_target = $(".glc-game-log [class*='-SendToLabel'] ~ button")[0];
      const sendto_mutation_config = { attributes: true, childList: true, characterData: true, subtree: true };
      window.sendToDefaultObserver.observe(sendto_mutation_target, sendto_mutation_config);
      sendToObserverInitialized = true;
    }
    
    if (diceObserverInitialized && sendToObserverInitialized) {
      if (window.gamelogObserver) {
        window.gamelogObserver.disconnect();
      }
      return true;
    }
    return false;
  };

  if (!initGamelogObservers()) {
    window.gamelogObserver = new MutationObserver(() => {
      initGamelogObservers();
    });
    window.gamelogObserver.observe(document.body, { childList: true, subtree: true, attributes: false, characterData: false });
  }


  $(".dice-roller > div img").on("contextmenu", function(e) {
    e.preventDefault();

    const $this = $(this);
    const currentCount = $this.attr("data-count");
    const nextCount = currentCount === undefined ? -1 : parseInt(currentCount) - 1;

    if (nextCount === 0) {
      $this.removeAttr('data-count');
      $this.parent().find('.dice-badge').remove();
    } else {
      update_dice_badge($this, nextCount);
    }

    sync_roll_mod_visibility();
  });

  if ($(".roll-button").length == 0) {
    const rollButton = $(`<button id='sendRoll' class="roll-button">Roll</button>`);
    const modInput = $(`<div class='roll-mod-container'>
        <button class="roll-button-mod dis roll_mods_button icon-disadvantage markers-icon"></button>
        <button class="roll-button-mod minus">-</button>
        <input class="roll-input-mod" type='number' value='0' step='1'></input>
        <button class="roll-button-mod plus">+</button>
        <button class="roll-button-mod adv roll_mods_button icon-advantage markers-icon"></button>
        <button id='contextSelect' type="button" aria-label="Roll options" class="roll-button" style="width:20px; left:unset; right:0px; border-radius:0px 10px 10px 0px; background-color:buttonface;"></button>
      </div>`)
    modInput.append(rollButton);

    
    $("body").append(modInput);
    let advDis;
    modInput.find('button.roll-button-mod').off('pointerdown.button touchstart.button').on('pointerdown.button touchstart.button', function(e){
      if(e.button === 2) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const clickedButton = $(this)
      const input = modInput.find('input');
      if(clickedButton.hasClass('minus')){
        input.val(parseInt(input.val())-1);
      }
      else if(clickedButton.hasClass('plus')){
        input.val(parseInt(input.val())+1);
      }
      else if (clickedButton.hasClass('adv')){
        advDis = 'kh';
        rollButton.trigger('pointerdown', { button: 0 });
      }
      else if(clickedButton.hasClass('dis')){
        advDis = 'kl'
        rollButton.trigger('pointerdown', { button: 0 });
      }
    });
  

    const getExpression = function(button) {
      $('[data-dd-action-name="Close Roll Dice"]').click();
      let modValue = parseInt($('.roll-input-mod').val()) || 0;

      const positiveTerms = [];
      const negativeTerms = [];
      const selectedDice = get_selected_dice();
      const diceToCount = selectedDice.length > 0 ? selectedDice : $('.dice-die-button__count');
      diceToCount.each(function() {
        let count, dieType;
        if($(this).is('.dice-die-button__count')){
          count = $(this).text();
          dieType = $(this).closest('[data-dice]').attr("data-dice");
        }
        else{
          count = $(this).attr("data-count");
          dieType = $(this).attr("alt");
        }

        const numericCount = parseInt(count);
        if (Number.isNaN(numericCount) || numericCount === 0) {
          return;
        }

        const normalizedTerm = `${Math.abs(numericCount)}${dieType}`;
        if (numericCount < 0) {
          negativeTerms.push(normalizedTerm);
        } else {
          positiveTerms.push(normalizedTerm);
        }
      });

      $('.dice-toolbar__dropdown-selected>div:first-of-type')?.click();

      let expression = positiveTerms.join('+');
      negativeTerms.forEach((term) => {
        expression = expression ? `${expression}-${term}` : `0-${term}`;
      });

      expression += modValue < 0 ? `${modValue}` : `+${modValue}`;
      
      if(advDis != undefined){
          expression = `{${expression},${expression}}${advDis}1`
      } 
      advDis = undefined;
      return expression;
    }

    rollButton.off('pointerdown.click touchstart.click').on('pointerdown.click touchstart.click', function (e) {
      if (e.button === 2) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const expression = getExpression(rollButton);
      window.diceRoller.roll(new DiceRoll(expression));
      clear_selected_dice();
    });
    rollButton.on("contextmenu", function (e) {
      e.preventDefault();
        const expression = getExpression(rollButton);
      	if (expression !== "1d20" && !/^1d20/gi.test(expression)) {
          damage_dice_context_menu(`${expression}`)
            .present(e.clientY-15, e.clientX+45);
        } else {
          standard_dice_context_menu(`${expression}`)
            .present(e.clientY-15, e.clientX+48);
        }
    })
    modInput.off('click.button').on('click.button', '#contextSelect', function(e){
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    });
    modInput.off('contextmenu').on('contextmenu', '#contextSelect', function(e){
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    });
    modInput.off('pointerdown.button touchstart.button').on('pointerdown.button touchstart.button', '#contextSelect', function(e){
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const contextMenuEvent = new MouseEvent('contextmenu', {
        clientX: e.clientX-30,
        clientY: e.clientY
      });
      rollButton[0].dispatchEvent(contextMenuEvent);
    });

  }

  if (window.chatObserver === undefined) {
    window.chatObserver = new ChatObserver();
  }
  window.chatObserver.observe($("#chat-text"));
  $(".GameLog_GameLog__2z_HZ").scroll(function() {
    if ($(this).scrollTop() >= 0) {
      $(this).removeClass("highlight-gamelog");
    }
  });

  // open, resize, then close the `Send To: (Default)` drop down. It won't resize unless it's open
  $("div.MuiPaper-root.MuiMenu-paper").click();
  setTimeout(function() {
    $("div.MuiPaper-root.MuiMenu-paper").css({
      "min-width": "200px"
    })
    $("div.MuiPaper-root.MuiMenu-paper").click();
  }, 0);

}
function find_currently_open_character_sheet() {
  if (is_characters_page()) {
    return window.location.pathname;
  }
  let sheet;
  $("#sheet").find("iframe").each(function () {
    const src = $(this).clone().attr("src");
    if (src != "") {
      sheet = src;
    }
  })
  return sheet;
}
function monitor_console_logs() {
  // slightly modified version of https://stackoverflow.com/a/67449524
  if (console.concerningLogs === undefined) {
    console.concerningLogs = [];
    console.otherLogs = [];
    function TS() {
      return (new Date).toISOString();
    }
    function addLog(log) {
      if (log.type !== 'log' && log.type !== 'debug') { // we don't currently track debug, but just in case we add them
        console.concerningLogs.unshift(log);
        if (console.concerningLogs.length > 100) {
          console.concerningLogs.length = 100;
        }

        if (get_avtt_setting_value("aggressiveErrorMessages") && !log.value?.some(v => typeof v == 'object' && v.doNotRelog == true)) {
          showError(new Error(`${log.type} ${log.value?.[0]}`), ...log.value);
        }
      } else {
        console.otherLogs.unshift(log);
        if (console.otherLogs.length > 100) {
          console.otherLogs.length = 100;
        }
      }
    }
    window.addEventListener('error', function(event) {
      addLog({
        type: "exception",
        timeStamp: TS(),
        value: [event.message, `${event.filename}:${event.lineno}:${event.colno}`, event.error?.stack]
      });
      return false;
    });
    window.addEventListener('onunhandledrejection', function(event) {
      addLog({
        type: "exception",
        timeStamp: TS(),
        value: [event.message, `${event.filename}:${event.lineno}:${event.colno}`, event.error?.stack]
      });
      return false;
    });
    window.onerror = function (error, url, line, colno) {
      addLog({
        type: "exception",
        timeStamp: TS(),
        value: [error, `${url}:${line}:${colno}`]
      });
      return false;
    }
    window.onunhandledrejection = function (event) {
      addLog({
        type: "promiseRejection",
        timeStamp: TS(),
        value: [event.message ?? event.reason?.message, event.reason?.stack]
      });
    }

    function hookLogType(logType) {
      const original = console[logType].bind(console);
      return function() {
        addLog({
          type: logType,
          timeStamp: TS(),
          value: Array.from(arguments)
        });
        original.apply(console, arguments);
      }
    }

    // we don't care about debug logs right now
    ['log', 'error', 'warn'].forEach(logType=> {
      console[logType] = hookLogType(logType)
    });
  }
}
function openDB() {
  
  let promises =[];
  promises.push(new Promise(async (resolve, reject) => {
      const DBOpenRequest = await indexedDB.open(`AboveVTT-${window.gameId}`, 2); // version 2
      DBOpenRequest.onsuccess = (e) => {       
        resolve(DBOpenRequest.result);
      };
      DBOpenRequest.onerror = (e) => {
        console.warn(e);
      };
      DBOpenRequest.onupgradeneeded = (event) => {
          const db = event.target.result;
          if(!db.objectStoreNames?.contains('exploredData')){
            const objectStore = db.createObjectStore("exploredData", { keyPath: "exploredId" });
          }
          if(!db.objectStoreNames?.contains('journalData')){
            const objectStore2 = db.createObjectStore("journalData", { keyPath: "journalId" });
          }
      };
    })
  );
   
  promises.push(new Promise((resolve, reject) => {
      const DBOpenRequest2 = indexedDB.open(`AboveVTT-Global`, 5);
      DBOpenRequest2.onsuccess = (e) => {
        resolve(DBOpenRequest2.result);
      };
      DBOpenRequest2.onerror = (e) => {
        console.warn(e);
      };
      DBOpenRequest2.onupgradeneeded = (event) => {
          const db = event.target.result;
          if(!db.objectStoreNames?.contains('customizationData')){
            const objectStore = db.createObjectStore("customizationData", { keyPath: "customizationId" });
          }
          if(!db.objectStoreNames?.contains('journalData')){
            const objectStore2 = db.createObjectStore("journalData", { keyPath: "journalId" });
          }
          if (db.objectStoreNames?.contains('avttFilePicker')) {
            db.deleteObjectStore('avttFilePicker');
          }
      };
    })
  );
  return Promise.all(promises);
}
function deleteDB(){
  let d = confirm("DELETE ALL LOCAL EXPLORE DATA (CANNOT BE UNDONE)");
  if (d === true) {
    const objectStore = gameIndexedDb.transaction([`exploredData`], "readwrite").objectStore('exploredData');
    const objectStoreRequest = objectStore.clear();
    objectStoreRequest.onsuccess = function(event) {       
      $('#exploredCanvas').remove();
      redraw_light();
      showTempMessage('This campaigns local explored vision data has been cleared.')
    };
  }
}
function deleteCurrentExploredScene(){
  let d = confirm("DELETE CURRENT SCENE EXPLORE DATA (CANNOT BE UNDONE)");
  if (d === true) {
    deleteExploredScene(window.CURRENT_SCENE_DATA.id)

  }
}

function deleteExploredScene(sceneId){
    const deleteRequest = gameIndexedDb
     .transaction([`exploredData`], "readwrite")
     .objectStore('exploredData')
     .delete(`explore${window.gameId}${sceneId}`);
    deleteRequest.onsuccess = function(event) {  
      if(sceneId == window.CURRENT_SCENE_DATA.id){
        $('#exploredCanvas').remove();
        redraw_light();
        showTempMessage('Scene Explore Trail Data Cleared')
      }        
    };
}
function sanitize_aoe_shape(shape){
     // normalize shape
     switch(shape) {
        case "cube":
            shape = "square";
            break;
        case "sphere":
        case "emanation":
            shape = "circle";
            break;
        case "cylinder":
            shape = "circle";
    }
    return shape
}
function get_available_styles(){
  const styles = [
        "Acid",
        "Bludgeoning",
        "Cold",
        "Darkness",
        "Default",
        "Fire",
        "Force",
        "Lightning",
        "Nature",
        "Necrotic",
        "Piercing",
        "Poison",
        "Psychic",
        "Radiant",
        "Slashing",
        "Thunder",
        "Water"
      ];
      if (typeof get_aoe_style_tokens === "function") {
        const builtInStyleKeys = new Set(styles.map(style => style.toLowerCase()));
        const customStyles = Object.keys(get_aoe_style_tokens())
          .filter(style => !builtInStyleKeys.has(style.toLowerCase()));
        styles.push(...customStyles);
      }
      if (typeof sort_styles_by_saved_aoe_order === "function") {
        return sort_styles_by_saved_aoe_order(styles);
      }
      return styles;
}
function add_aoe_to_statblock(html, followingText = ''){

  html = html.replaceAll(/&shy;|­/gi, '')
    .replace(/(?:[^\S\r\n]*\r?\n){2,}[^\S\r\n]*/g, ' ') // heals the blank line runs left behind by previously injected buttons

  const aoeRegEx = /(([\d]+)-foot(?:(?:-long(?:,)? ([\d]+)-foot-wide)|(?:-radius(?:, ([\d]+)-foot-high)?))?\s+([a-zA-Z]+))((?:(?!\d+-foot)(?![^<]*>)[^<])*)/gi;

  return html.replaceAll(aoeRegEx, function(m, m1, m2, m3, m4, m5, m6, offset, source) {
    const shape = m5.toLowerCase();

    // Guard clause for unsupported shapes
    if (shape !== 'cone' && shape !== 'sphere' && shape !== 'cube' && shape !== 'cylinder' && shape !== 'line') {
      return `${m}`;
    }

    if (shape === 'emanation') {
      return `${m}`;
    }

    let aoeType = 'default';
    const availableStyles = get_available_styles().map(s => s.toLowerCase().trim());
    if (m6 !== undefined) {
      const words = m6.toLowerCase().trim().split(/[^\d\w]+/gi).filter(Boolean);
      
      for (let i = 0; i < words.length; i++) {
        const candidate = words.slice(0, words.length -i).join('-');
        if (availableStyles.includes(candidate)) {
          aoeType = candidate;
          break;
        }
      }
    }
    if (aoeType === 'default') {
      const followingHtml = source.slice(offset + m1.length);
      const sameParagraph = followingHtml.split(/<\/p\s*>/i)[0];
      const template = document.createElement('template');
      template.innerHTML = sameParagraph;

      const damageText = (template.content.textContent + followingText).split(/\b\d+-foot\b/i)[0];
      for (const damageType of damageText.matchAll(/\b([a-zA-Z]+)\s+damage\b/gi)) {
        const candidate = damageType[1].toLowerCase();
        if (availableStyles.includes(candidate)) {
          aoeType = candidate;
          break;
        }
      }
    }
    const lineWidthAttr = shape === 'line' 
      ? ` data-line-width=${m3 !== undefined ? `'${m3}'`: '5'}` 
      : '';

    return `<button class='avtt-aoe-button' border-width='1px' title='Place area of effect token' data-shape='${shape}' data-style='${aoeType}' data-size='${m2}' data-name='${m5} AoE'${lineWidthAttr}>${m1}</button>${m6 !== undefined ? m6 : ''}`;
  });
}
async function embedDDBSection(target){
  const ddbSections = target.find('.journal-ddb-section-embed')
  const promises = [];
  for(let i = 0; i<ddbSections.length; i++){
    const $section = $(ddbSections[i]);
    let url = $section.text().replaceAll("’", "'");
    if(!url.includes('dndbeyond.com/sources'))
      continue;
    const promise = new Promise((resolve, reject) => { 
      fetch_tooltip_immediate([undefined, url], url, (tooltip)=>{
        resolve(tooltip);
      });
    });
    const tooltip = await promise;
    const html = $(tooltip.Tooltip).find('.tooltip-body>div:first-of-type');
    $section.replaceWith(html);
  }
  return true;
}
function add_aoe_statblock_click(target, tokenId = undefined){
  target.find(`button.avtt-aoe-button`).off('click.aoe').on('click.aoe', function(e) {
    e.stopPropagation();
    const color = $(this).attr('data-style');
    let shape = $(this).attr('data-shape')
    let feet = $(this).attr('data-size');
    const name = $(this).attr('data-name');
    const lineWidth = $(this).attr('data-line-width');



    if(is_abovevtt_page() || window.self != window.top){
      window.top.hide_player_sheet();
      window.top.minimize_player_sheet();
      const circleIsSquare = window.top.get_avtt_setting_value('circleIsSquare');
      shape = window.top.sanitize_aoe_shape(shape);
      if(circleIsSquare && shape == 'circle'){
        shape = 'square';
        feet *= 2;
      }

      let options = window.top.build_aoe_token_options(color, shape, feet / window.top.CURRENT_SCENE_DATA.fpsq, name, lineWidth / window.top.CURRENT_SCENE_DATA.fpsq)
      if(name == 'Darkness' || name == 'Maddening Darkness' ){
        options = {
          ...options,
          darkness: true
        }
      }
      //if single token selected, place there:
      if(window.top.CURRENTLY_SELECTED_TOKENS.length == 1) {
        window.top.place_aoe_token_at_token(options, window.top.TOKEN_OBJECTS[window.top.CURRENTLY_SELECTED_TOKENS[0]]);
      } 
      else if (window.top.TOKEN_OBJECTS[tokenId] != undefined && !window.top.TOKEN_OBJECTS[tokenId].options.combatGroupToken){
        window.top.place_aoe_token_at_token(options, window.top.TOKEN_OBJECTS[tokenId]);
      }else {
        window.top.place_aoe_token_in_centre(options)
      }
    }
    else if(window.sendToTab != undefined){
      const data = {color: color, shape: shape, feet: feet, name: name, lineWidth: lineWidth, tokenId: tokenId}
      tabCommunicationChannel.postMessage({
        msgType: 'placeAoe',
        data: data,
        sendTo: window.sendToTab
      });
    }
  })
}


/** Logs that are super noisy should be sent through here.
 * This allows us to enable these logs on the fly when we need to debug things that would otherwise flood the console 
 * @param message the args of the console log 
 * iIf the first value is a number it will only display that log if window.enableNoiseLogs is >= to that number
 * 
 * 0: important debugging logs but not needed for logs sent from users
 * 
 * 4: Very spamy logs, often mouse move events
 * */
function noisy_log(...message) {
  if(window.enableNoisyLogs==undefined) return;
  const level = parseInt(message[0]);
  if(!isNaN(level)){
    message.shift();
    if(window.enableNoisyLogs >= level) 
      console.debug(...message);
    return;
  }
  console.debug(...message); 
}



/** Runs the dice notation/aoe replacements over an html string. */
function apply_avtt_roll_button_markup(html, followingText = ''){
  const dashToMinus = /([\s>])−(\d)/gi

  // apply most specific regex first matching all possible ways to write a dice notation
  // to account for all the nuances of DNDB dice notation.
  // numbers can be swapped for any number in the following comment
  // matches "1d10", " 1d10 ", "1d10+1", " 1d10+1 ", "1d10 + 1" " 1d10 + 1 "
  const diceModifier = `(?:min\\d+|ro(?:[<>=]{1,2})?\\d+|k[hl]\\d+|!(?:\\d*(?:[<>=]{1,2})?\\d*)*(?:[*x]\\d+)?)`;
  const singleDiceTerm = `\\d*d\\d+${diceModifier}*`;
  const subFormula = `(?:[+-]?\\s*(?:${singleDiceTerm}|\\d+)(?:\\s*[+-]\\s*(?:${singleDiceTerm}|\\d+))*)`;
  const groupDiceTerm = `\\{(?:\\s*${subFormula}\\s*,)*\\s*(?:[+-]?\\s*${singleDiceTerm}(?:\\s*[+-]\\s*(?:${singleDiceTerm}|\\d+))*)\\s*(?:,\\s*${subFormula}\\s*)*\\}${diceModifier}*`;
  const rollFormula = `(?:[+-]?\\s*(?:${singleDiceTerm}|${groupDiceTerm})\\s*)(?:\\s*[+-]\\s*(?:${singleDiceTerm}|${groupDiceTerm}|\\d+))*`;

  const strongRoll = new RegExp(`(\\s*)(<strong>)(${rollFormula})(<\\/strong>)`, 'gi');
  const damageRollRegexBracket = new RegExp(`\\s*\\((${rollFormula})\\)`, 'gi');
  const damageRollRegex = new RegExp(`\\s*([:\\s>]|^)(${rollFormula})([\\.\\):\\s<,]|\$)`, 'gi');
  const hitRollRegexBracket = /\s*(?<![0-9]+d[0-9]+)(\()([+-]\s?[0-9]+)(\))/gi
  const hitRollRegex = /\s*(?<!(?:[0-9]+d)?[0-9]+)([:\s>]|^)([+-]\s?[0-9]+)([:\s<,]|$)/gi
  const rechargeRegEx = /\s*(Recharge [0-6]?\s?[—–-]?\s?[0-6])/gi
  const actionType = "roll"

  const updated = html
    .replaceAll(/[\u200B-\u200D\uFEFF]/gi, '')
    .replaceAll(/(ro|!\d*)&lt;/gi, '$1<')
    .replaceAll(/(ro|!\d*)&gt;/gi, '$1>')
    .replaceAll(strongRoll, `$1$3`)
    .replaceAll(dashToMinus, `$1-$2`)
    .replaceAll(damageRollRegexBracket, ` <button data-exp='$1' data-mod='' data-rolltype='damage' data-actiontype='${actionType}' class='avtt-roll-button' title='${actionType}'>($1)</button>`)
    .replaceAll(damageRollRegex, ` $1<button data-exp='$2' data-mod='' data-rolltype='damage' data-actiontype='${actionType}' class='avtt-roll-button' title='${actionType}'>$2</button>$3`)
    .replaceAll(hitRollRegexBracket, ` <button data-exp='1d20' data-mod='$2' data-rolltype='to hit' data-actiontype=${actionType} class='avtt-roll-button' title='${actionType}'>$1$2$3</button>`)
    .replaceAll(hitRollRegex, ` $1<button data-exp='1d20' data-mod='$2' data-rolltype='to hit' data-actiontype=${actionType} class='avtt-roll-button' title='${actionType}'>$2</button>$3`)
    .replaceAll(rechargeRegEx, `<button data-exp='1d6' data-mod='' data-rolltype='recharge' data-actiontype='Recharge' class='avtt-roll-button' title='${actionType}'>$1</button>`)

  return add_aoe_to_statblock(updated, followingText);
}


function should_roll_scan_text(textNode){
  const parent = textNode.parentElement;
  if(parent == undefined) return false;
  if(parent.closest('a, button, input, textarea, select, script, style, svg, .ignore-abovevtt-formating, .abovevtt-slash-command-journal, .injected-input, .added-input-desc, .table-row-drag-handle, .add-table-row') != null) return false;
  return true
}

/** Replaces a slash command element's content with its rolled formula button. */
function apply_avtt_slash_command_button(sourceElement, targetElement){
  const slashCommands = [...sourceElement.innerHTML.matchAll(multiDiceRollCommandRegex)];
  if (slashCommands.length === 0) return;
  noisy_log("inject_dice_roll slashCommands", slashCommands);
  let updatedInnerHtml = sourceElement.innerHTML;
  try {
    slashCommands[0][0] = slashCommands[0][0].replace(/\(|\)/ig, '');
    const diceRoll = DiceRoll.fromSlashCommand(slashCommands[0][0], window.PLAYER_NAME, window.PLAYER_IMG, "character", window.PLAYER_ID); // TODO: add gamelog_send_to_text() once that's available on the characters page without avtt running
    updatedInnerHtml = updatedInnerHtml.replace(updatedInnerHtml, `<button class='avtt-roll-formula-button integrated-dice__container' title="${diceRoll.action?.toUpperCase() ?? "CUSTOM"} : ${diceRoll.rollType?.toUpperCase() ?? "ROLL"}${diceRoll.spellSave != undefined ? ` : ${diceRoll.spellSave.toUpperCase()}`: ""}" data-slash-command="${slashCommands[0][0]?.replace(/[><\s]+$|^[<>\s]+/gi, '')}">${diceRoll.expression}</button>`);
  } catch (error) {
    console.warn("inject_dice_roll failed to parse slash command. Removing the command to avoid infinite loop", slashCommands, slashCommands[0][0]);
    updatedInnerHtml = updatedInnerHtml.replace(updatedInnerHtml, '');
  }
  $(targetElement).empty().append(updatedInnerHtml);
}
/* The character sheet snippets will format partial dice rolls due to snippet formulas. Eg <strong>1d8</strong>+5
   This function unwraps those roll formulas to ensure proper dice roll injection. */
function unwrap_roll_formulas(sheetElement){
  const diceModifier = String.raw`(?:\d*d\d+(?:(?:min\d+)|(?:ro(?:[<>=]{1,2})?\d+)|(?:k[hl]\d+)|(?:!(?:\d*(?:[<>=]{1,2})?\d*)*(?:[*x]\d+)?))*)`;
  const subFormula = String.raw`(?:[+-]?\s*(?:${diceModifier}|\d+)(?:\s*[+-]\s*(?:${diceModifier}|\d+))*)`;
  const groupDiceTerm = String.raw`\{(?:\\s*${subFormula}\s*,)*\s*(?:[+-]?\s*${diceModifier}(?:\s*[+-]\s*(?:${diceModifier}|\d+))*)\s*(?:,\s*${subFormula}\s*)*\}(?:(?:min\d+)|(?:ro(?:[<>=]{1,2})?\d+)|(?:k[hl]\d+)|(?:!(?:\d*(?:[<>=]{1,2})?\d*)*(?:[*x]\d+)?))*`;
  const diceTerm = String.raw`(?:${diceModifier}|${groupDiceTerm})`;
  const rollFragment = new RegExp(String.raw`^\s*(?:${diceTerm}(?:\s*[+\-−]\s*(?:${diceTerm}|\d+))*|[+\-−]\s*\d+)\s*$`, 'i');
  const inlineFormattingElements = sheetElement.querySelectorAll('strong, b, em, i, span, u, mark');

  for(const element of inlineFormattingElements){
    if(rollFragment.test(element.textContent)){
      element.replaceWith(sheetElement.ownerDocument.createTextNode(element.textContent));
    }
  }
}

/** Injects roll/aoe buttons into a dnd sheet one editable text node at a time so the replacements can't rewrite the sheet's own markup. */
function add_roll_buttons_to_text(sheetElement){
  const ownerDocument = sheetElement.ownerDocument;
  unwrap_roll_formulas(sheetElement);
  sheetElement.normalize(); // stripping the previous buttons leaves split text nodes that would break the matches below
  const walker = ownerDocument.createTreeWalker(sheetElement, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  while (walker.nextNode()) {
    textNodes.push(walker.currentNode);
  }

  for (const textNode of textNodes) {
    if (textNode.nodeValue.trim() === '') continue;
    if (!should_roll_scan_text(textNode)) continue;

    const escaped = textNode.nodeValue.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    let followingText = '';
    const paragraph = textNode.parentElement.closest('p');
    if (paragraph && sheetElement.contains(paragraph)) {
      const range = ownerDocument.createRange();
      range.setStartAfter(textNode);
      range.setEnd(paragraph, paragraph.childNodes.length);
      followingText = range.cloneContents().textContent;
    }
    const updated = apply_avtt_roll_button_markup(escaped, followingText);
    if (updated === escaped) continue;

    const parsed = ownerDocument.createElement('template');
    parsed.innerHTML = updated;
    if (parsed.content.querySelector('.avtt-roll-button, .avtt-aoe-button') == null) continue;

    textNode.parentNode.replaceChild(parsed.content, textNode);
  }

  $(sheetElement).find('.abovevtt-slash-command-journal').each(function(){
    apply_avtt_slash_command_button(this, this);
  });
}

function add_journal_roll_buttons(target, tokenId=undefined, specificImage=undefined, specificName=undefined){
  
  let pastedButtons = target.find('.avtt-roll-button, .integrated-dice__container, .avtt-aoe-button');

  for(let i=0; i<pastedButtons.length; i++){
    $(pastedButtons[i]).replaceWith($(pastedButtons[i]).text());
  }
  const tokenExists = tokenId != undefined && window.all_token_objects?.[tokenId] != undefined;
  const rollImage = specificImage ? specificImage : tokenExists ? window.all_token_objects[tokenId].options.imgsrc : window.PLAYER_IMG
  const rollName = specificName ? specificName : tokenExists ? window.all_token_objects[tokenId].options.revealname == true || window.all_token_objects[tokenId].options.player_owned ? window.all_token_objects[tokenId].options.name : '' : window.PLAYER_NAME

  const clickHandler = function(clickEvent) { 
    if(clickEvent.button === 2) return;
		clickEvent.preventDefault();
		clickEvent.stopPropagation();
		clickEvent.stopImmediatePropagation();
    roll_button_clicked(clickEvent, rollName, rollImage, tokenId ? "monster" : undefined, tokenId)
  };

  const rightClickHandler = function(contextmenuEvent) {
    contextmenuEvent.stopPropagation();
    roll_button_contextmenu_handler(contextmenuEvent, rollName, rollImage, tokenId ? "monster" : undefined, tokenId);
  }

  let currentElement = $(target).clone()
  
  add_roll_buttons_to_text(currentElement[0])

  let $newHTML = $(`<div></div>`).html(currentElement.html());


  
  
  let $currTarget = $(target) 
  const sidebar = $currTarget.closest('.ct-sidebar__inner');
  if(sidebar.length>0 && sidebar.find(`[class*='styles_gameLogPane']`).length == 0){
    
    const currentTargetClone = $currTarget.clone(true, true);
    currentTargetClone.show(); // incase of edits
    $currTarget.hide();
    $currTarget.before(currentTargetClone);
    currentTargetClone.find(`[style*='display: none']`).remove();

    //observer to see if original data edited
    const observer = new MutationObserver((mutationsList) => {
        observer.disconnect();
        currentTargetClone.remove();
        mutationsList.every(mutation =>{
          $(mutation.target).closest('.above-vtt-visited').removeClass('above-vtt-visited');
        }) 
    });

    
    observer.observe($(target)[0], { characterData: true, subtree: true })
    target = currentTargetClone;
    $currTarget = $(target);
    add_aoe_statblock_click($currTarget, tokenId);
  } 
  
  $currTarget.html($newHTML[0].innerHTML);
  $currTarget.find('.above-vtt-visited[style*="display: none"]').remove();


 


  
  $currTarget.find('button.avtt-roll-button[data-rolltype]').each(function(){
    const targetButton = $(this);
    let rollAction = targetButton.prevUntil('em>strong').find('strong').last().text().replace('.', '');
    rollAction = (rollAction == '') ? targetButton.prev('strong').last().text().replace('.', '') : rollAction;
    rollAction = (rollAction == '') ? targetButton.prevUntil('strong').last().prev().text().replace('.', '') : rollAction;
    rollAction = (rollAction == '') ? targetButton.parent().prevUntil('em>strong').find('strong').last().text().replace('.', '') : rollAction;
    rollAction = (rollAction == '') ? targetButton.closest('.mon-stat-block__attribute-value').prev().text().replace('.', '') : rollAction;
    rollAction = (rollAction == '') ? targetButton.closest('.mon-stat-block__tidbit, [class*="styles_attribute"]').find('>.mon-stat-block__tidbit-label, >[class*="styles_attributeLabel"]').text().replace('.', '') : rollAction;
    rollAction = (rollAction == '') ? (targetButton.prev().text().replace('.', '').toLowerCase() == 'initiative' ? 'Initiative' : '') : rollAction;
    let rollType = targetButton.attr('data-rolltype')
    let newStatBlockTables = targetButton.closest('table').find('tbody tr:first th').text().toLowerCase();
    if(newStatBlockTables.includes('str') || newStatBlockTables.includes('int')){
      rollAction =  targetButton.closest('tr').find('th').text();
      rollType = targetButton.closest('td').index() == 2 ? 'Check' : 'Save'
    }
    else if(targetButton.closest('table').find('tr:first').text().toLowerCase().includes('str')){
      let statIndex = targetButton.closest('table').find('tr button').index(targetButton);  
      let stats = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']
      rollAction = stats[statIndex%6];
      if(statIndex > 6)
        rollType = 'Save'
      else
        rollType = 'Check'
    }
    else if(targetButton.closest('.ability-block__stat, [class*="styles_stat__"]')?.find('.ability-block__heading, [class*="styles_statHeading"]').length>0){
      rollAction = targetButton.closest('.ability-block__stat, [class*="styles_stat__"]')?.find('.ability-block__heading, [class*="styles_statHeading"]').text();
      rollType = 'Check'
    } else if(targetButton.closest('.dnd-sheet .abilities-table-container').length>0){
      if(targetButton.closest('td').length>0){
        const $dataCells = targetButton.closest('tr').children('td:not(.table-row-drag-handle)');
        const columnIndex = $dataCells.index(targetButton.closest('td'));
        rollAction = $dataCells.first().text();
        rollType = columnIndex === 1 ? 'Check' : 'Save';
      }
    } else if(targetButton.closest('.dnd-sheet .skills-box').length>0){
      if(targetButton.closest('td').length>0){
        rollAction = `${targetButton.closest('tr').find('td:nth-last-child(2)').text()} (${targetButton.closest('tr').find('td:last').text()})`;
        rollType = 'Check'
      }
    } else if(targetButton.closest('.dnd-sheet .combat-metric').length>0){
      rollAction = targetButton.closest('.dnd-sheet .combat-metric').find('.label').text();
      rollType = 'roll'
    } else if(targetButton.closest('.dnd-sheet .hp-box').length>0){
      rollAction = targetButton.closest('.box-field').parent().find('.label').text();
      rollType = 'roll'
    } else if(targetButton.closest('.dnd-sheet .attacks-field').length>0){
      if(targetButton.closest('td').length>0){
        const $dataCells = targetButton.closest('tr').children('td:not(.table-row-drag-handle)');
        const columnIndex = $dataCells.index(targetButton.closest('td'));
        rollAction = $dataCells.first().text();
        if(columnIndex === 1){ 
          rollType = 'To Hit';
        }else if(columnIndex === 2){
          rollType = 'Damage';
          let saveText = targetButton.closest('td').prev('td').text();
          const regex = /\D*(\d+)\s+(CON|INT|WIS|CHA|DEX|STR).*|.*(CON|INT|WIS|CHA|DEX|STR)\s+(\d+)\D*/i
          if(saveText.match(regex)){
            saveText = saveText.replace(regex, '$2$3 $1$4').trim();
            if(saveText != undefined) targetButton.attr('data-save', saveText);
          }
        }
      }
    }

    if (rollAction == '' || rollAction == undefined){
      rollAction = 'custom';
    } 
    else if(rollAction.replace(' ', '').toLowerCase() == 'savingthrows'){ 
      rollAction = targetButton[0].previousSibling?.nodeValue?.replace(/[\W]+/gi, '');
      rollAction = (rollAction == '') ? targetButton.prev()?.text()?.replace(/[\W]+/gi, '') : rollAction;
      rollType = 'Save';  
    }
    else if(rollAction.replace(' ', '').toLowerCase() == 'skills'){
      rollAction = targetButton[0].previousSibling?.nodeValue?.replace(/[\W]+/gi, '');
      rollAction = (rollAction == '') ? targetButton.prev()?.text()?.replace(/[\W]+/gi, '') : rollAction;
      rollType = 'Check'; 
    }
    else if(rollAction.replace(' ', '').toLowerCase() == 'proficiencybonus'){
      rollAction = 'Proficiency Bonus';
      rollType = 'roll';  
    }
    else if(rollAction.replace(' ', '').toLowerCase() == 'hp' || rollAction.replace(' ', '').toLowerCase() == 'hitpoints'){
      rollAction = 'Hit Points';
      rollType = 'roll';  
    }
    else if(rollAction.replace(' ', '').toLowerCase() == 'initiative'){
      rollType = 'Check';
    }
    
    const followingText = targetButton[0].nextSibling?.textContent?.trim()?.split(' ')[0]
    
    const damageType = followingText && window.ddbConfigJson?.damageTypes?.some(d => d.name.toLowerCase() == followingText.toLowerCase()) ? followingText : undefined
    if(damageType != undefined){
      targetButton.attr('data-damagetype', damageType);
    }
    if(followingText && followingText.toLowerCase().match(/^\s*heal(ing)?/i)) rollType = 'Heal';
    targetButton.attr('data-actiontype', rollAction);
    targetButton.attr('data-rolltype', rollType);
    
   
  })

  const tokenName = window.all_token_objects && window.all_token_objects[tokenId]?.options?.name ? window.all_token_objects[tokenId]?.options?.name  : window.PLAYER_NAME
  const tokenImage = window.all_token_objects && window.all_token_objects[tokenId]?.options?.imgsrc ? window.all_token_objects[tokenId]?.options?.imgsrc : window.PLAYER_IMG
  const entityType = tokenId ? "monster" : "character";

  // terminate the clones reference, overkill but rather be safe when it comes to memory
  currentElement = null;
  const avttRollButtons = $currTarget.find(".avtt-roll-button");
  bindTouchAwareRollHandler(avttRollButtons, 'click', clickHandler);
  avttRollButtons.off('contextmenu').on('contextmenu', rightClickHandler);
  avttRollButtons.off('click.prevent').on('click.prevent', function(e){
    e.preventDefault();
    e.stopPropagation();
  });

  const avttRollFormulaButtons = $currTarget.find(".avtt-roll-formula-button");
  bindTouchAwareRollHandler(avttRollFormulaButtons, 'avttRoll', function(clickEvent) {
    if (clickEvent.button === 2) return;
    clickEvent.preventDefault();
    clickEvent.stopPropagation();
    clickEvent.stopImmediatePropagation();
    const slashCommand = $(clickEvent.currentTarget).attr("data-slash-command");
    const followingText = $(clickEvent.currentTarget)[0].nextSibling?.textContent?.trim()?.split(' ')[0]
    const damageType = followingText && window.ddbConfigJson.damageTypes.some(d => d.name.toLowerCase() == followingText.toLowerCase()) ? followingText : undefined     
    const diceRoll = DiceRoll.fromSlashCommand(slashCommand, tokenName, tokenImage, entityType, tokenId, damageType); // TODO: add gamelog_send_to_text() once that's available on the characters page without avtt running
    window.diceRoller.roll(diceRoll, undefined, undefined, undefined, undefined, damageType);
  });
  avttRollFormulaButtons.off('contextmenu.rpg-roller').on('contextmenu.rpg-roller', function(e){
    e.stopPropagation();
    e.preventDefault();
    let rollData = {}
    if($(this).hasClass('avtt-roll-formula-button')){
      rollData = DiceRoll.fromSlashCommand($(this).attr('data-slash-command'))
    }
    else{
      rollData = getRollData(this)
    }
    
    
    if (rollData.rollType === "damage" || (rollData.expression !== "1d20" && !/^1d20/gi.test(rollData.expression))) {
      const followingText = this.nextSibling?.textContent?.trim()?.split(' ')[0]
      const damageType = followingText && window.ddbConfigJson.damageTypes.some(d => d.name.toLowerCase() == followingText.toLowerCase()) ? followingText : undefined
      damage_dice_context_menu(rollData.expression, rollData.modifier, rollData.rollTitle, rollData.rollType, tokenName, tokenImage, entityType, tokenId, damageType, undefined)
        .present(e.clientY, e.clientX, e.currentTarget.ownerDocument)
    } else {
      standard_dice_context_menu(rollData.expression, rollData.modifier, rollData.rollTitle, rollData.rollType, tokenName, tokenImage, entityType, tokenId)
        .present(e.clientY, e.clientX, e.currentTarget.ownerDocument)
    }
  })
  const snippetContainer = $currTarget.closest('.ct-feature-snippet, [class*="styles_snippet"]')
  if(is_characters_page() && snippetContainer.length > 0 && (snippetContainer.find('.avtt-roll-formula-button').length > 0 || snippetContainer.find('.avtt-roll-button').length > 0)){
    const snippetTitle = snippetContainer.find('>.ct-feature-snippet__heading, >[class*="styles_heading"]');
    bindTouchAwareRollHandler(snippetTitle, 'roll', function (e) {
      if (e.button === 2) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if($(e.target).text().includes('Recharge'))
        return;
      let rollButtons = $(e.currentTarget).closest('.ct-feature-snippet, [class*="styles_snippet"]').find('.avtt-roll-button:not([data-rolltype="recharge"]), .avtt-roll-formula-button');
      


      const displayName = specificName 
        ? specificName 
          : window.PLAYER_NAME || "THE DM";
      const creatureAvatar = specificImage || window.PLAYER_IMG;
      $(e.currentTarget).closest('.ct-feature-snippet, [class*="styles_snippet"]').find('.avtt-aoe-button')?.click();
      for(let i = 0; i<rollButtons.length; i++){      
        let data = getRollData(rollButtons[i]);
        let diceRoll;

       
        if(data.expression != undefined){
          const buffedExpression = adjustRollWithRollBuffs(`${data.expression}${data.modifier}`, data.rollType, $(e.currentTarget));
          
          if (/^1d20[+-]([0-9]+)/g.test(data.expression)) {

             if(e.altKey){
                if(e.shiftKey){
                  diceRoll = new DiceRoll(`3d20kh1${data.modifier}`, data.rollTitle, data.rollType, displayName, creatureAvatar, "monster");
                 }
                 else if((!isMac() && e.ctrlKey) || e.metaKey){
                  diceRoll = new DiceRoll(`3d20kl1${data.modifier}`, data.rollTitle, data.rollType, displayName, creatureAvatar, "monster");
                 }
             }
             else if(e.shiftKey){
              diceRoll = new DiceRoll(`2d20kh1${data.modifier}`, data.rollTitle, data.rollType, displayName, creatureAvatar, "monster");
             }
             else if((!isMac() && e.ctrlKey) || e.metaKey){
              diceRoll = new DiceRoll(`2d20kl1${data.modifier}`, data.rollTitle, data.rollType, displayName, creatureAvatar, "monster");
             }else{
              diceRoll = new DiceRoll(buffedExpression, data.rollTitle, data.rollType, displayName, creatureAvatar, "monster")
             }
          }
          else{
            diceRoll = new DiceRoll(buffedExpression, data.rollTitle, data.rollType, displayName, creatureAvatar, "monster")
          }

          window.diceRoller.roll(diceRoll, true, window.CHARACTER_AVTT_SETTINGS.critRange ? window.CHARACTER_AVTT_SETTINGS.critRange : 20, window.CHARACTER_AVTT_SETTINGS.crit ? window.CHARACTER_AVTT_SETTINGS.crit : 2, data.spellSave, data.damageType);
        }
      }
    })
    snippetTitle.off("click.prevent").on("click.prevent", function (e) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    });
    snippetTitle.addClass('rollable-snippet-title');
  }
  $currTarget.find("p>em>strong, p>strong>em, div>strong>em, div>em>strong, p>span>em>strong, p>span>strong>em").off("contextmenu.sendToGamelog").on("contextmenu.sendToGamelog", function (e) {
		e.preventDefault();
		if(e.altKey || e.shiftKey || (!isMac() && e.ctrlKey) || e.metaKey)
		return;
		let outerP = e.target.closest('p, div').outerHTML;
		const regExFeature = new RegExp(`${e.target.outerHTML.replace(/([\(\)])/g,"\\$1")}[\\s\\S]+?(?=(<\/p>|<\/div>|<strong><em|<em><strong))`, 'gi');
		let match = outerP.match(regExFeature);


		if(match){
			let matched = `<p>${match[0]}</p>`;
		

			if ($(e.target.closest('p, div')).find('em>strong, strong>em').length == 1){
				let nextParagraphs = $(e.target.closest('p, div')).nextUntil('p:has(>em>strong), p:has(>strong>em), div:has(>strong>em), div:has(>em>strong)');
				for(let i=0; i<nextParagraphs.length; i++){   
				matched = `${matched}${nextParagraphs[i].outerHTML.trim()}`;
				}
			}
		
		
			matched = `<div>${matched}</div>`;
			send_html_to_gamelog(matched);
		}
		
	})

  bindTouchAwareRollHandler($currTarget.find("p>em>strong, p>strong>em, div>strong>em, div>em>strong, p>span>em>strong, p>span>strong>em"), 'roll', function (e) {
    if (e.button === 2) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    if($(e.target).text().includes('Recharge'))
      return;
    let rollButtons = $(e.currentTarget).closest('em:has(strong), strong:has(em)').nextUntil(':has(.avtt-ability-roll-button)').closest('.avtt-roll-button:not([data-rolltype="recharge"])');
    

    $(e.target.closest('p, div')).find('.avtt-aoe-button')?.click();
    for(let i = 0; i<rollButtons.length; i++){      
      let data = getRollData(rollButtons[i]);
      let diceRoll;

      if(data.expression != undefined){
        if (/^1d20[+-]([0-9]+)/g.test(data.expression)) {
           if(e.altKey){
              if(e.shiftKey){
                diceRoll = new DiceRoll(`3d20kh1${data.modifier}`, data.rollTitle, data.rollType, rollName, rollImage, "monster");
               }
               else if((!isMac() && e.ctrlKey) || e.metaKey){
                diceRoll = new DiceRoll(`3d20kl1${data.modifier}`, data.rollTitle, data.rollType, rollName, rollImage, "monster");
               }
           }
           else if(e.shiftKey){
            diceRoll = new DiceRoll(`2d20kh1${data.modifier}`, data.rollTitle, data.rollType, rollName, rollImage, "monster");
           }
           else if((!isMac() && e.ctrlKey) || e.metaKey){
            diceRoll = new DiceRoll(`2d20kl1${data.modifier}`, data.rollTitle, data.rollType, rollName, rollImage, "monster");
           }else{
            diceRoll = new DiceRoll(data.expression, data.rollTitle, data.rollType, rollName, rollImage, "monster")
           }
        }
        else{
          diceRoll = new DiceRoll(data.expression, data.rollTitle, data.rollType, rollName, rollImage, "monster")
        }
      


        window.diceRoller.roll(diceRoll, true, undefined, undefined, undefined, data.damageType);

      }
    }
  })
  let abilities= $currTarget.find("p>em>strong, p>strong>em, div>strong>em, div>em>strong, p>span>em>strong, p>span>strong>em");

  for(let i = 0; i<abilities.length; i++){
    if (!abilities[i].textContent.replace(/[\u200B-\u200D\uFEFF]/g, '').trim()) {
      $(abilities[i]).removeClass('avtt-ability-roll-button');
      continue;
    }
    if($(abilities[i]).closest('em:has(strong), strong:has(em)').nextUntil('em:has(strong), strong:has(em)').is('.avtt-roll-button, :has(.avtt-roll-button)')){
      $(abilities[i]).toggleClass('avtt-ability-roll-button', true);
    }
  }
  console.groupEnd()
}
/**
 * Posts a message to the chat when a player connected to the server.
 */
function report_connection() {
  if (!is_abovevtt_page())
    return;
  setTimeout(() => {
    let msgdata = {
      player: window.PLAYER_NAME,
      img: window.PLAYER_IMG,
      text: PLAYER_NAME + " has connected to the server!",
    };
    window.MB.inject_chat(msgdata);
  }, 5000)
}
/**
 * Notifie about player joining the game.
 */
function notify_player_join() {
  if (window.DM || !is_abovevtt_page())
    return;
  const playerdata = {
    abovevtt_version: window.AVTT_VERSION,
    player_id: window.PLAYER_ID,
    pc: read_pc_object_from_character_sheet(window.PLAYER_ID)
  };

  noisy_log("Sending playerjoin msg, abovevtt version: " + playerdata.abovevtt_version + ", sheet ID:" + window.PLAYER_ID);
  whenAvailable('JOURNAL', function () { window.MB.sendMessage("custom/myVTT/playerjoin", playerdata) });
}

/**
 * Load dice configuration from DDB.
 */
function extract_dice_sets(response) {
  const diceFamilies = response?.data?.familySets ?? response?.data?.diceSets ?? response?.familySets ?? response?.diceSets ?? response?.data ?? response;
  if (!Array.isArray(diceFamilies)) return [];

  return diceFamilies.flatMap(family => family?.sets?.definitionData ?? []);
}

function init_my_dice_details(){
  window.diceDetailsPromise = new Promise(resolve => {
    get_cobalt_token(function (token) {
      const request = url => new Promise(requestResolve => {
        window.ajaxQueue.addRequest({
          type: 'GET',
          url,
          contentType: "application/json; charset=utf-8",
          dataType: 'json',
          beforeSend: function (xhr) {
            xhr.setRequestHeader('Authorization', 'Bearer ' + token);
          },
          xhrFields: {
            withCredentials: true
          },
          success: requestResolve,
          error: function(xhr, status, error) {
            console.warn(`Dice service request failed for ${url}`, status, error);
            requestResolve(undefined);
          }
        });
      });

      Promise.all([
        request("https://dice-service.dndbeyond.com/diceuserconfig/v1/get"),
        request("https://dice-service.dndbeyond.com/dice/v1/getallfamilysets")
      ]).then(([diceConfig, familySets]) => {
        window.mydice = diceConfig;
        window.diceSets = extract_dice_sets(familySets);
        resolve({diceConfig, diceSets: window.diceSets});
      });
    });
  });

  return window.diceDetailsPromise;
}
/**
 * Attempts to convert the output of an rpgDiceRoller DiceRoll to the DDB format.
 * If the conversion is successful, it will be sent over the websocket, and this will return true.
 * If the conversion fails for any reason, nothing will be sent, and this will return false,
 * @param {String} expression the dice rolling expression; ex: 1d20+4
 * @param {Boolean} toSelf    whether this is sent to self or everyone
 * @returns {Boolean}         true if we were able to convert and send; else false
 */
//currently used for flat value rolls



function general_statblock_formating(input){
  input = input.replace(/&nbsp;/g,' ')

  //bold top of statblock info
  input = input.replace(/^(Senses|Gear|Skills|Damage Resistances|Resistances|Immunities|Damage Immunities|Damage Vulnerabilities|Condition Immunities|Languages|Proficiency Bonus|Saving Throws)/gi, `<strong>$1</strong>`)
  input = input.replace(/^(Speed|Hit Points|HP|AC|Armor Class|Challenge|CR)([\s<][\d\()<])/gi, `<strong>$1</strong>$2`)
  // Remove space between letter ranges
  // e.g. a- b
  input = input.replace(/([a-z])- ([a-z])/gi, '$1$2');
  // Replace with right single quote
  input = input.replace(/'/g, '’');
  // e.g. Divine Touch. Melee Spell Attack:
  input = input.replace(
      /^(\s*(?:<[a-z][\w:-]*\b[^>]*>\s*)*)(([a-z0-9]+[\s]?){1,7})(\([^\)]+\))?(\.)([\s]+)?((Melee|Ranged|Melee or Ranged) (Weapon Attack:|Spell Attack:|Attack Roll:))?/gi,
      function(match, prefix, name, word, qualifier, period, spacing, attack) {
        const hasBold = /<(?:strong|b)\b/i.test(prefix);
        const hasItalic = /<(?:em|i)\b/i.test(prefix);
        if (hasBold && hasItalic) return match;

        let heading = `${name}${period}`;
        if (!hasBold) heading = `<strong>${heading}</strong>`;
        if (!hasItalic) heading = `<em>${heading}</em>`;
        let detail = `${qualifier || ''}${spacing || ''}${attack || ''}`;
        if (detail.replace(/[\u200B-\u200D\uFEFF]/g, '').trim() && !hasItalic) detail = `<em>${detail}</em>`;
        return `${prefix}${heading}${detail}`;
      }
  ).replace(/[\s]+\./gi, '.').replace(/<em><\/em>/gi, '');

  // Find actions requiring saving throws
  input = input.replace(
      /(?<!\])(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw:/gi,
      '<em>$1 Saving Throw:</em>'
  );
  // Emphasize hit
  input = input.replace(/Hit:/g, '<em>Hit:</em>');
  // Emphasize hit or miss
  input = input.replace(/Hit or Miss:/g, '<em>Hit or Miss:</em>');
  // Emphasize trigger (2024 monsters)
  input = input.replace(/Trigger:/g, '<em>Trigger:</em>');
  // Emphasize response (2024 monsters)
  input = input.replace(/Response:/g, '<em>Response:</em>');
  // Emphasize failure/success (2024 monsters)
  input = input.replace(/Failure:/g, '<em>Failure:</em>');
  input = input.replace(/Success:/g, '<em>Success:</em>');
  input = input.replace(/Success or Failure:/g, '<em>Success or Failure:</em>');
  input = input.replace(/Failure or Success:/g, '<em>Failure or Success:</em>');

  return input;
        
}

function process_monitored_logs() {
  console.concerningLogs ??= [];
  console.otherLogs ??= [];
  const logs = [...console.concerningLogs, ...console.otherLogs].sort((a, b) => a.timeStamp < b.timeStamp ? 1 : -1);
  let processedLogs = [];
  logs.forEach(log => {
    let messageString = `\n${log.type.toUpperCase()} ${log.timeStamp}`;
    // processedLogs.push(prefix);
    log.value.forEach((value, index) => {
      try {
        const logItem = log.value[index];
        let logString = '\n';
        if (typeof logItem === "object") {
          logString += `      ${JSON.stringify(logItem)}`;
        } else {
          logString += `      ${logItem}`;
        }
        messageString += logString.replaceAll(MYCOBALT_TOKEN, '[REDACTED]').replaceAll(window.CAMPAIGN_SECRET, '[REDACTED]');
      } catch (err) {
        console.debug("failed to process log value", err);
      }
    })
    processedLogs.push(messageString);
  });
  return processedLogs.join('\n');
}



let diceWorkerUrlsPromise;

function discover_dice_worker_urls() {
  diceWorkerUrlsPromise ??= new Promise(resolve => {
    const maxAttempts = 3;
    const retryBaseDelay = 2000;
    const attemptTimeout = 15000;
    let attempt = 0;

    const discover = () => {
      attempt++;
      const iframe = document.createElement('iframe');
      let pollingInterval;
      let timeout;
      let settled = false;
      const finish = workerUrls => {
        if (settled) return;
        settled = true;
        clearInterval(pollingInterval);
        clearTimeout(timeout);
        iframe.remove();
        if (workerUrls || attempt >= maxAttempts) {
          resolve(workerUrls);
        } else {
          setTimeout(discover, retryBaseDelay * Math.pow(2, attempt - 1));
        }
      };
      const findWorkerUrls = () => {
        try {
          const resourceUrls = iframe.contentWindow.performance
            .getEntriesByType('resource')
            .map(entry => entry.name);
          const physicsWorkerUrl = resourceUrls.find(url => url.includes('/dice/mobile/physicsWorker.'));
          const renderedWorkerUrl = resourceUrls.find(url => url.includes('/dice/mobile/renderedWorker.'));
          if (physicsWorkerUrl && renderedWorkerUrl) {
            finish({physicsWorkerUrl, renderedWorkerUrl});
          }
        } catch (error) {
          console.debug('Dice worker URLs are not available from the My Dice iframe yet', error);
        }
      };

      iframe.hidden = true;
      iframe.addEventListener('load', () => {
        findWorkerUrls();
        pollingInterval = setInterval(findWorkerUrls, 250);
      }, {once: true});
      timeout = setTimeout(() => finish(undefined), attemptTimeout);
      iframe.src = '/my-dice';
      document.body.append(iframe);
    };

    discover();
  });

  return diceWorkerUrlsPromise;
}

function create_dice_worker(url, name) {
  return new Worker(url, {
    name: JSON.stringify({
      name,
      isDebug: false,
      isPhysicsDebug: false,
      isMobileApp: false,
      isAnimationsDisabled: false,
      nodeEnv: 'production',
      env: 'production',
      user: {
        id: window.myUser,
      }
    }),
    type: 'module'
  });
}

function initialize_dice_worker(worker, drawingSurface, frameloop) {
  const props = {dpr: 1, frameloop};
  worker.postMessage({
    type: 'init',
    payload: {
      props,
      drawingSurface,
      width: drawingSurface.width,
      height: drawingSurface.height,
      top: 0,
      left: 0,
      pixelRatio: 1
    }
  }, [drawingSurface]);
  worker.postMessage({type: 'props', payload: props});
}

async function configure_rendered_dice(renderer, physicsWorker) {
  const {diceSets = []} = await (window.diceDetailsPromise ?? Promise.resolve({diceSets: window.diceSets ?? []}));
  const {setId} = window.mydice.data;
  const userSettings = window.mydice?.data?.settings;

  renderer.postMessage({type: 'diceSets', payload: diceSets});
  renderer.postMessage({type: 'preRoll', payload: {data: {setId}}});
  renderer.postMessage({
    type: 'userSettings',
    payload: {
      shadowQuality: userSettings?.shadowQuality,
      particlesEnabled: userSettings?.particlesEnabled,
      volume: userSettings?.volume
    }
  }); 
     
  renderer.postMessage({type: 'props', payload: {dpr: 1, frameloop: 'demand'}});
}

function play_rendered_dice_sound({url, volume = 0.5} = {}) {
  if (!url) return;
  const normalizedVolume = Number(volume) * (window.mydice?.data?.settings?.volume ?? 0.5);
  const audio = new Audio(url);
  audio.volume = Math.max(0, Math.min(1, normalizedVolume > 1 ? normalizedVolume / 100 : normalizedVolume));
  audio.play().catch(error => noisy_log(2, 'Unable to play rendered dice sound', error));
}



async function add_new_dice(){
  const workerUrls = await discover_dice_worker_urls();
  if (!workerUrls) {
    console.warn('Unable to discover DDB dice worker URLs after multiple attempts');
    return;
  }
  const {physicsWorkerUrl, renderedWorkerUrl} = workerUrls;
  const canvas = document.createElement("canvas");
  canvas.classList.add('dice-container');


  const canvas2 = document.createElement("canvas");

  canvas2.classList.add('dice-container');
 
  const getDiceViewportSize = (visibleSidebarWidth = is_sidebar_visible() ? get_sidebar_width() : 0) => ({
    width: Math.max(0, window.innerWidth - (visibleSidebarWidth ?? 0)),
    height: window.innerHeight
  });
  const resizeDiceCanvases = mydebounce(() => {
    const visibleSidebarWidth = is_sidebar_visible() ? get_sidebar_width() : 0;
    const {width, height} = getDiceViewportSize(visibleSidebarWidth);

    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas2.style.width = `${width}px`;
    canvas2.style.height = `${height}px`;

    canvas.style.setProperty('--sidebar-width', `${visibleSidebarWidth}px`);
    canvas2.style.setProperty('--sidebar-width', `${visibleSidebarWidth}px`);
    
    physicsWorker.postMessage({
        "type": "resize",
        "payload": {
            "width": width,
            "height": height,
            "top": 0,
            "left": 0,
        }

    });
    renderer.postMessage({
        "type": "resize",
        "payload": {
            "width": width,
            "height": height,
            "top": 0,
            "left": 0,
        }
    });
  }, 500);
  
  const initialSize = getDiceViewportSize();
  canvas.width = initialSize.width;
  canvas2.width = initialSize.width;
  canvas.height = initialSize.height;
  canvas2.height = initialSize.height;

  $('body').append(canvas,canvas2);


  const physicsWorker = create_dice_worker(physicsWorkerUrl, 'physics');
  const renderer = create_dice_worker(renderedWorkerUrl, 'rendered');

  const offscreen = canvas.transferControlToOffscreen();
  const offscreen2 = canvas2.transferControlToOffscreen();


  initialize_dice_worker(physicsWorker, offscreen, 'never');
  initialize_dice_worker(renderer, offscreen2, 'demand');



  
  physicsWorker.onmessage = (e)=>{
      if(e.data.type == 'preRoll'){
        renderer.postMessage(e.data);
      }   
      else  if (e.data.type === 'componentMounted') {
        physicsWorker.postMessage({type: 'props', payload: {dpr: 1, frameloop: 'never'}}); 
      }
      else if(e.data.type == 'renderDice'){
        renderer.postMessage(e.data)
      } else {
        noisy_log('Unhandled physics worker message', e.data);
      }
  }
  renderer.onmessage = event => handle_rendered_dice_message(event, renderer, physicsWorker);
  $(window).off('resize.canvas2').on('resize.canvas2', resizeDiceCanvases);
}
function handle_rendered_dice_message(event, renderer, physicsWorker) {
  const {type, payload} = event.data;
  if (type === 'componentMounted') {
    configure_rendered_dice(renderer, physicsWorker);
  } else if (type === 'playSound' || type === 'PlaySound') {
    play_rendered_dice_sound(payload);
  } else if(type === 'dice/roll/fulfilled'){
    window.diceRoller.sendNewFulfilled();
  } else if(type === 'removeRoll'){
    physicsWorker.postMessage(event.data);
  } else if(type === 'workerLog'){
    noisy_log('Dice render worker log', payload); 
  } else if(type === 'preRoll'){
    if(payload.message?.data?.rolls?.length > 0){
      physicsWorker.postMessage({
          payload: {...payload.message},
          type: 'startRoll'
      });
    }
  } else {
    noisy_log('Unhandled dice render worker message', event.data);
  }
}
function sendPointerEvent(targetSelector='', type="pointerdown", options = {}){
  const pointerEvent = new PointerEvent(type, options)
  const target = $(targetSelector);
  console.assert(target.length>0, `Target not found for pointer event. Target selector: ${targetSelector}`, pointerEvent);
  target[0]?.dispatchEvent(pointerEvent);
}
/**
 * Creates a transparent context background that can be clicked to close items
 * @param {String[]} closeItemTargets - An array of jQuery selectors for items to close when the background is clicked
 * @param {function} callback - A callback function to execute after the items are closed
 * @returns 
 */
function create_context_background(closeItemTargets = [], callback = function(){}) {
  
  const removeItems = function(e, eventElement) {
    e.stopPropagation();
    e.preventDefault();
    const selectors = closeItemTargets.join(',');
    $(selectors).remove();
    $(eventElement).remove();
    callback();
  }
  const contextBackground = $('<div id="tokenOptionsClickCloseDiv" class="avtt-context-background"></div>');
  contextBackground.on('click', function(e){
    removeItems(e, this);
  });
  contextBackground.on('contextmenu', function(e){
    removeItems(e, this);
  })
  $('body').append(contextBackground);
  return contextBackground;
}
function is_release_build() {
  return (!is_beta_build() && !is_local_build());
}
function is_beta_build() {
  return AVTT_ENVIRONMENT.versionSuffix?.includes("beta");
}
function is_local_build() {
  return AVTT_ENVIRONMENT.versionSuffix?.includes("local");
}

/** @return {boolean} true if the current page url includes "/characters/<someId>"  */
function is_characters_page() {
  return window.location.pathname.match(charactersPageRegex)?.[0] !== undefined;
}

/** @return {boolean} true if the current page url includes "/characters/"  */
function is_characters_list_page() {
  return window.location.pathname.match(/\/characters(?!\/\d)/)?.[0] !== undefined;
}

/** @return {boolean} true if the current page url includes "/characters/[number]/builder"  */
function is_characters_builder_page() {
  return window.location.pathname.match(/\/characters\/[0-9]+\/builder/)?.[0] !== undefined;
}


/** @return {boolean} true if the current page url includes "/campaigns/"  */
function is_campaign_page() {
  return window.location.pathname.includes("/campaigns/") && !window.location.search.includes("dm=true");
}

/** @return {boolean} true if the current page url includes "/campaigns/"  */
function is_spectator_page() {
  return window.location.search.includes("spectator=true");
}

/** @return {boolean} true if the current page url includes "/encounters/"  */
function is_encounters_page() {
  return window.location.search.includes("dm=true");
}
function get_logging_level() {
  const match = window.location.search.match(/log=(\d+)/);
  if (match) {
    return parseInt(match[1]);
  }
  return undefined;
}
/** @return {boolean} true if the url has abovevtt=true, and is one of the pages that we allow the app to run on */
function is_abovevtt_page() {
  // we only run the app on the enounters page (DM), and the characters page (players)
  // we also only run the app if abovevtt=true is in the query params
  return window.location.search.includes("abovevtt=true") && (is_encounters_page() || is_characters_page() || is_spectator_page());
}

/** @return {boolean} true if the current page url includes "/campaigns/" and the query contains "popoutgamelog=true" */
function is_gamelog_popout() {
  return is_campaign_page() && window.location.search.includes("popoutgamelog=true");
}
var MYCOBALT_TOKEN = false;
var MYCOBALT_TOKEN_EXPIRATION = 0;
/**
 * UNIFIED TOKEN HANDLING
 * Triggers callback with a valid DDB cobalt token
 * @param {Function} callback
 * @returns void
 */
function get_cobalt_token(callback) {
  if (Date.now() < MYCOBALT_TOKEN_EXPIRATION) {
    noisy_log("TOKEN IS CACHED");
    callback(MYCOBALT_TOKEN);
    return;
  }
  noisy_log("GETTING NEW TOKEN");
  $.ajax({
    url: "https://auth-service.dndbeyond.com/v1/cobalt-token",
    type: "post",
    xhrFields: {
      // To allow cross domain cookies
      withCredentials: true
    },
    success: function(data) {
      noisy_log("GOT NEW TOKEN");
      MYCOBALT_TOKEN = data.token;
      MYCOBALT_TOKEN_EXPIRATION = Date.now() + (data.ttl * 1000) - 10000;
      callback(data.token);
    }
  });
}
function removeError() {
  $("#above-vtt-error-message").remove();
  if(typeof remove_loading_overlay == "function")
    remove_loading_overlay(); // in case there was an error starting up, remove the loading overlay, so they're not completely stuck
  delete window.logSnapshot;
}

function createCustomOnedriveChooser(text, callback = function(){}, selectionMode = 'single', selectionType = ['photo', '.webp']){
  let button = $(`<button class="launchPicker"><span class='onedrive-btn-status'></span>${text}</button>`);
  button.off('click.onedrive').on('click.onedrive', function(e){
    e.stopPropagation();
    launchPicker(e, callback, selectionMode, selectionType);
  })
  return button;
}

function createCustomAvttChooser(text, callback = function () { }, selectionType = []) {
  let button = $(`<button class="avttPicker"><span class='avtt-btn-status'></span>${text}</button>`);
  button.off('click.avtt').on('click.avtt', function (e) {
    e.stopPropagation();
    launchFilePicker(callback, selectionType);
  })
  return button;
}
function createCustomDropboxChooser(text, options) {
  let button = $(`<button class="dropboxChooser"><span class="dropin-btn-status"></span>${text}</button>`)
  button.off('click.dropbox').on('click.dropbox', function(e){
    e.stopPropagation();
    Dropbox.choose(options)
  })
  return button;
}

function dropBoxOptions(callback, multiselect = false, fileType=['images', 'video']){

  let options = {
     // Required. Called when a user selects an item in the Chooser.
      success: function(files) {
        for(let i = 0; i<files.length; i++){
          files[i].name = files[i].name.replace(/\.[0-9a-zA-Z]*$/g, '')
        }
        callback(files)
          //alert("Here's the file link: " + files[0].link)
      },

      // Optional. Called when the user closes the dialog without selecting a file
      // and does not include any parameters.
      cancel: function() {

      },
      linkType: "preview",
      multiselect: multiselect,
      extensions: fileType,
      folderselect: false, 
  }

  return options
}
/** Displays an error to the user. Only use this if you don't want to look for matching github issues
 * @see showError
 * @param {Error} error an error object to be parsed and displayed
 * @param {string|*[]} extraInfo other relevant information */
function showErrorMessage(error, ...extraInfo) {
  removeError();
  window.logSnapshot = process_monitored_logs(false);
  if (!(error instanceof Error)) {
    if (typeof error === "object") {
      error = JSON.stringify(error);
    } 
    error = new Error(error?.toString());
  }

  const stack = error.stack || new Error().stack;
  error.doNotRelog = true;
  if (!stack.includes("console.error")) {
    console.error(error, ...extraInfo);
  }
  if(stack.includes('Internal Server Error') && stack.includes('AboveApi.getScene')){
    if(!window.DM){
      extraInfo.push('<br/><b>The last scene players were on may have been deleted by the DM. Ask the DM to click the player button beside an existing scene. Even if one is already highlighted click it again to update the server info.</b>')
    }
    else{
      extraInfo.push('<br/><b>The scene you are trying to load does not exist. You may have deleted it - try setting the DM scene to an existing map.</b>')
    }
  }
  const messageOnly = extraInfo[0] == 'messageOnly';
  if(messageOnly){
    extraInfo.shift();
  }
  const extraStrings = extraInfo.map(ei => {
    if (typeof ei === "object") {
      return JSON.stringify(ei)
    } else {
      return ei?.toString()
    }
  }).join('<br />');
  if(typeof error.message == 'object'){
    error.message = JSON.stringify(error.message);
  }
  let container = $("#above-vtt-error-message");
  if ($('#error-message-stack').length == 0) {
    $("#above-vtt-error-message").remove();
    const container = $(`
      <div id="above-vtt-error-message" ${messageOnly ? `class="small-error"` : ''}>
        ${messageOnly ? '' : '<h2>An unexpected error occurred!</h2>'}
        <h3 id="error-message">${error.message}</h3>
        <div id="error-message-details" style="max-height: 200px; overflow-y: auto;">${extraStrings}</div>
       ${messageOnly ? '' : `<pre id="error-message-stack" style='max-height: 200px;'>${error.message}<br/>${extraStrings}</pre>`}
        <div id="error-github-issue"></div>
        <div class="error-message-buttons">
          <button id="close-error-button">Close</button>
          ${messageOnly ? '' : `<button id="copy-error-button">Copy logs to clipboard</button>`}
        </div>
      </div>
    `);
    $(document.body).append(container);
  } else {
    $("#error-message-stack").append("<br /><br />---------- Another Error Occurred ----------<br /><br />");
  }

  $("#error-message-stack")
    .append('<br />')
    .append(stack);

  $("#close-error-button").on("click", removeError);

  $("#copy-error-button").on("click", function () {
    copy_to_clipboard(build_external_error_message());
  });

  if (get_avtt_setting_value("aggressiveErrorMessages")) {
    $("#error-message-stack").show();
  }
}
function showHardwareAccelWarning(){
  if (localStorage.getItem("HardwareAccelWarningDismissed") === "true") 
    return;
  let canvas = document.createElement('canvas');
  if(!!(canvas?.getContext("webgl", {failIfMajorPerformanceCaveat: true}) || canvas?.getContext("experimental-webgl", {failIfMajorPerformanceCaveat: true}))){
    canvas = null;
    return;
  }
  $("#above-vtt-error-message").remove();
  const container = $(`
    <div id="above-vtt-error-message">
      <h2>Hardware Acceleration is not detected</h2>
      <div id="error-message-details">
        <p>It is recommended to enable hardware acceleration in your browser settings then restart your browser.</p>
      </div>
      <label style="display:flex;align-items:center;margin-top:0.75rem;cursor:pointer;">
        <input id="hardware-accel-warning-hide" type="checkbox" style="margin-right:0.5rem;">
        Do not show again
      </label>
      <div class="error-message-buttons">
        <button id="close-error-button">Close</button>
      </div>
    </div>
  `);
  $(document.body).append(container);
  $("#close-error-button").off().on("click", () => {
    if ($("#hardware-accel-warning-hide").is(":checked")) {
      localStorage.setItem("HardwareAccelWarningDismissed", "true");
    }
    removeError();
  });
}
function showDiceDisabledWarning(){
  window.diceWarning = 1;
  let container = $("#above-vtt-error-message");
  container.remove();
  container = $(`
      <div id="above-vtt-error-message" class="small-error">
        <h2>DDB dice roller not detected</h2>
        <div id="error-message-details">Dice must be enabled on the character sheet for AboveVTT to function properly.</div>
        <div class="error-message-buttons">
          <button id="close-error-button">Close</button>
        </div>
      </div>
    `)
  
  $(document.body).append(container);

  $("#close-error-button").on("click", removeError);
}

function showGoogleDriveWarning(){
  let container = $("#above-vtt-error-message");
  container.remove();
  container = $(`
      <div id="above-vtt-error-message">
        <h2>Google Drive Issue</h2>
        <h3 id="error-message">Google has made changes</h3>
        <div id="error-message-details"><p> If you moved/updated/reuploaded the file you may need a new link. It's possible the link is not shared publicly. If it does not come from 'share->copy link' on the site or the url does not have 'id=' in it it may be a link format we do not currently support. Feel free to reach out to us on discord if you find a different format.</p><p>Otherwise Google has made some changes to google drive links that may cause maps and other images/audio/video to no longer load. </p><p>They no longer support (it was never officially supported) google drive as a public host.</p> <p>We suggesting moving to other hosts such as dropbox, onedrive, imgur, or your prefered hosting solution.</p><p> For more information or help with other hosting options see our discord: <a href='https://discord.com/channels/815028457851191326/823177610149756958/1201995534038990909'>Google Drive Issue</a></p></div>
        <div class="error-message-buttons">
          <button id="close-error-button">Close</button>
        </div>
      </div>
    `)
  
  $(document.body).append(container);

  $("#close-error-button").on("click", removeError);
}

/** Displays an error to the user, and looks for matching github issues
 * @param {Error} error an error object to be parsed and displayed
 * @param {string|*[]} extraInfo other relevant information */
function showError(error, ...extraInfo) {
  if(error instanceof noLogError) 
    return;
  
  if (!(error instanceof Error)) {
    if (typeof error === "object") {
      error = JSON.stringify(error);
    } 
    error = new Error(error?.toString());
  }

  $('#loadingStyles').remove(); 
  showErrorMessage(error, ...extraInfo);

  $("#above-vtt-error-message .error-message-buttons").append(`<div style="float: right;top:-22px;position:relative;">Use this button to share logs with developers!<span class="material-symbols-outlined" style="color:red;font-size: 40px;top: 14px;position: relative;">line_end_arrow_notch</span></div>`);

  look_for_github_issue(error.message, ...extraInfo)
    .then((issues) => {
      add_issues_to_error_message(issues, error.message);
    })
    .catch(githubError => {
      noisy_log("look_for_github_issue", "Failed to look for github issues", githubError);
    });
  remove_loading_overlay();
}

function build_external_error_message(limited = false) {
  const codeBookend = "\n```\n";

  const error = $("#error-message-stack").html().replaceAll("<br />", "\n").replaceAll("<br/>", "\n").replaceAll("<br>", "\n");
  const formattedError = `**Error:**${codeBookend}${error}${codeBookend}`;

  const environment = JSON.stringify({
    avttVersion: `${window.AVTT_VERSION}${AVTT_ENVIRONMENT.versionSuffix}`,
    browser: get_browser(),
  });
  const formattedEnvironment = `**Environment:**${codeBookend}${environment}${codeBookend}`;

  const formattedConsoleLogs = `**Other Logs:**${codeBookend}${window.logSnapshot}`; // exclude the closing codeBookend, so we can cleanly slice the full message

  const fullMessage = formattedError + formattedEnvironment + formattedConsoleLogs;

  if (limited) {
    return fullMessage.slice(0, 2000) + codeBookend;
  }

  return fullMessage + codeBookend;
}

function add_issues_to_error_message(issues, errorMessage) {
  if (issues.length > 0) {

    let ul = $("#error-issues-list");
    if (ul.length === 0) {
      ul = $(`<ul id="error-issues-list" style="list-style: inside"></ul>`);
      $("#error-github-issue").append(`<p class="error-good-news">We found some issues that might be similar. Check them out to see if there's a known workaround for the error you just encountered.</p>`);
      $("#error-github-issue").append(ul);
    }

    issues.forEach(issue => {
      const li = $(`<li><a href="${issue.html_url}" target="_blank">${issue.title}</a></li>`);
      ul.append(li);
      if (issue.labels.find(l => l.name === "workaround")) {
        li.addClass("github-issue-workaround");
      }
    });

  }

  // give them a button to create a new github issue.
  // If this gets spammed, we can change the logic to only include this if issues.length === 0
  if ($("#create-github-button").length === 0) {
    $("#error-github-issue").append(`<div style="margin-top:20px;">Creating a Github Issue <i>(account required)</i> is very helpful. It gives the developers all the details they need to fix the bug. Alternatively, you can use the copy "Copy Error Message" button and then paste it on the AboveVTT <a style="font-weight:bold;text-decoration: underline;" target="_blank" href="https://discord.gg/cMkYKqGzRh">Discord Server</a>. Watch threads in discord channel #bugs-n-screenshots for known issues, it may also be addressed in #support.</div>`);
    const githubButton = $(`<button id="create-github-button" style="float: left">Create Github Issue</button>`);
    githubButton.click(function() {
      const textToCopy = $("#error-message-stack").html().replaceAll("<br />", "\n").replaceAll("<br/>", "\n").replaceAll("<br>", "\n");
      const environment = JSON.stringify({
        avttVersion: `${window.AVTT_VERSION}${AVTT_ENVIRONMENT.versionSuffix}`,
        browser: get_browser(),
      });
      const errorBody = build_external_error_message(true);
      noisy_log("look_for_github_issue", `appending createIssueUrl`, errorMessage, errorBody);
      open_github_issue(errorMessage, errorBody);
    });
    $("#above-vtt-error-message .error-message-buttons").append(githubButton);
  }
}

function showTempMessage(messageString, options = { fadeDelay: 1000, fadeTime: 1000 }) {
  $('.abovevttTempMessage').remove();
  let messageBox = $(`<div class='abovevttTempMessage'>${messageString}</div>`);
  $('body').append(messageBox);
  setTimeout(function(){
    messageBox.fadeOut(options.fadeTime, function() { $(this).remove(); });
  }, options.fadeDelay);
}
function convertMmSsToMs(text) {
  const [minutes, seconds] = text.split(':').map(Number); //
  const totalMilliseconds = (minutes * 60 + seconds) * 1000; //
  return totalMilliseconds;
}
function convertMsToMmSs(duration) {
  return  `${`${Math.floor(duration / 60000)}`.padStart(2, '0')}:${`${Math.floor((duration % 60000) / 1000)}`.padStart(2, '0')}`
}
function setTimerInterval(timerBox, startTime){
  const intervalTime = 1000;
  return setInterval(function(){
    window.chatTimers[startTime].remaining -= intervalTime;
    if(window.chatTimers[startTime].remaining <= 0){
      clearInterval(window.chatTimers[startTime].interval);
      setTimeout(function(){
        timerBox.remove();
      }, 5000)
      timerBox.find('.timerBar').css('color', 'red');
      delete window.chatTimers[startTime];
    } else {
      const timerExists = $(`.chatTimer[data-start="${startTime}"]`).length > 0;
      if(!timerExists){
        $(".glc-game-log > [class*='-GameLog']").before(timerBox);
      }
      const timeRemainingString = convertMsToMmSs(window.chatTimers[startTime].remaining);
      timerBox.find('.timerBar').text(timeRemainingString);
    }
  }, intervalTime);
  
}
function create_gamelog_timer(message, duration = 60000, startTime = Date.now(), showCancelButton = window.DM) {
    
  if(window.chatTimers === undefined){
    window.chatTimers = {};
  }


  
  let timerId;
  const startTimeString = convertMsToMmSs(duration);
  const timerBox = $(`<div class='chatTimer' data-start='${startTime}'><span class='timerMessage'>${message}</span><span class='timerBar'>${startTimeString}</span></div>`);
  const closeButton = $(`<span class='timerCloseButton'>&#10006;</span>`);
  closeButton.on('click', function(){
    clearInterval(window.chatTimers[startTime].interval);
    timerBox.remove();
  });
  
  if(showCancelButton){
    const buttonContainer = $(`<span class='timerButtonContainer'></span>`);

    const cancelButton = $(`<span class='timerCancelButton material-symbols-outlined'>stop</span>`);
    cancelButton.on('click', function(){
      clearInterval(window.chatTimers[startTime].interval);
      delete window.chatTimers[startTime];
      timerBox.remove();
      window.MB.sendMessage("custom/myVTT/cancelTimer", {startTime});
    });
    buttonContainer.append(cancelButton);
  

    const pauseButton = $(`<span class='timerPauseButton material-symbols-outlined'>pause</span>`);
    pauseButton.on('click', function(){
      if(pauseButton.hasClass('paused')){
        const newEndTime = Date.now() + window.chatTimers[startTime].remaining;
        const newDuration = newEndTime - startTime;
        window.chatTimers[startTime].interval = setTimerInterval(timerBox, startTime);
        pauseButton.removeClass('paused');
        pauseButton.text('pause');
        window.MB.sendMessage("custom/myVTT/restartTimer", {startTime, newDuration});
      }else{
        clearInterval(window.chatTimers[startTime].interval);
        window.MB.sendMessage("custom/myVTT/pauseTimer", {startTime});
        pauseButton.addClass('paused');
        pauseButton.text('play_arrow');
      }

    });
    buttonContainer.append(pauseButton);
    timerBox.append(buttonContainer);
  }
  timerBox.append(closeButton);
  $(".glc-game-log > [class*='-GameLog']").before(timerBox);
  window.chatTimers[startTime]= {
    remaining: duration,
    interval: setTimerInterval(timerBox, startTime)
  }
}
/** The string "THE DM" has been used in a lot of places.
 * This prevents typos or case sensitivity in strings.
 * @return {String} "THE DM" */
const dm_id = "THE DM";
// Use Acererak as the avatar, because he's on the DMG cover... but also because he's the fucking boss!
var dmAvatarUrl = "https://www.dndbeyond.com/avatars/thumbnails/30/787/140/140/636395106768471129.jpeg";
const defaultAvatarUrl = "https://www.dndbeyond.com/content/1-0-2416-0/skins/waterdeep/images/characters/default-avatar.png";

/** an object that mimics window.pcs, but specific to the DM */
function generic_pc_object(isDM) {
  let pc = {
    decorations: {
      backdrop: { // barbarian because :shrug:
        largeBackdropAvatarUrl: "https://www.dndbeyond.com/avatars/61/473/636453122224164304.jpeg",
        smallBackdropAvatarUrl: "https://www.dndbeyond.com/avatars/61/472/636453122223383028.jpeg",
        backdropAvatarUrl: "https://www.dndbeyond.com/avatars/61/471/636453122222914252.jpeg",
        thumbnailBackdropAvatarUrl: "https://www.dndbeyond.com/avatars/61/474/636453122224476777.jpeg"
      },
      characterTheme: {
        name: "DDB Red",
        isDarkMode: false,
        isDefault: true,
        backgroundColor: "#FEFEFE",
        themeColor: "#C53131"
      },
      avatar: {
        avatarUrl: defaultAvatarUrl,
        frameUrl: null
      }
    },
    id: 0,
    image: defaultAvatarUrl,
    isAssignedToPlayer: false,
    name: "Unknown Character",
    sheet: "",
    userId: 0,
    passivePerception: 8,
    passiveInvestigation: 8,
    passiveInsight: 8,
    armorClass: 8,
    abilities: [
      {name: "str", save: 0, score: 10, label: "Strength", modifier: 0},
      {name: "dex", save: 0, score: 10, label: "Dexterity", modifier: 0},
      {name: "con", save: 0, score: 10, label: "Constitution", modifier: 0},
      {name: "int", save: 0, score: 10, label: "Intelligence", modifier: 0},
      {name: "wis", save: 0, score: 10, label: "Wisdom", modifier: 0},
      {name: "cha", save: 0, score: 10, label: "Charisma", modifier: 0}
    ],
    proficiencyGroups: [
      {group: 'Languages', values: ''}
    ]
  };
  if (isDM) {
    pc.image = dmAvatarUrl;
    pc.decorations.avatar.avatarUrl = dmAvatarUrl;
    pc.name = dm_id;
  }
  return pc;
}

function color_for_player_id(playerId) {
  const pc = find_pc_by_player_id(playerId);
  return color_from_pc_object(pc);
}

function color_from_pc_object(pc) {
  if (!pc) return get_token_color_by_index(-1);
  if (pc.name === dm_id && pc.id === 0) {
    // this is a DM pc object. The DM uses the default DDB theme
    return pc.decorations.characterTheme.themeColor;
  }
  const isDefaultTheme = !!pc.decorations?.characterTheme?.isDefault;
  if (!isDefaultTheme && pc.decorations?.characterTheme?.themeColor) { // only the DM can use the default theme color
    return pc.decorations.characterTheme.themeColor;
  } else {
    const pcIndex = window.pcs.findIndex(p => p.id === pc.id);
    return get_token_color_by_index(pcIndex);
  }
}

function hp_from_pc_object(pc) {
  let hpValue = 0;
  if (!isNaN((pc?.hitPointInfo?.current))) {
    hpValue += parseInt(pc.hitPointInfo.current);
  }
  if (!isNaN((pc?.hitPointInfo?.temp))) {
    hpValue += parseInt(pc.hitPointInfo.temp);
  }
  return hpValue;
}
function max_hp_from_pc_object(pc) {
  if (!isNaN((pc?.hitPointInfo?.maximum))) {
    return parseInt(pc.hitPointInfo.maximum);
  }
  return 1; // this is wrong, but we want to avoid any NaN results from division
}
function hp_aura_color_from_pc_object(pc) {
  const hpValue = hp_from_pc_object(pc);
  const maxHp = max_hp_from_pc_object(pc);
  return token_health_aura(Math.round((hpValue / maxHp) * 100));
}
function hp_aura_box_shadow_from_pc_object(pc) {
  const auraValue = hp_aura_color_from_pc_object(pc);
  return `${auraValue} 0px 0px 11px 3px`;
}
function speed_from_pc_object(pc, speedName = "Walking") {
  return pc?.speeds?.find(s => s.name === speedName)?.distance || 0;
}

/** @return {string} The id of the player as a string, {@link dm_id} for the dm */
function my_player_id() {
  if (window.DM) {
    return dm_id;
  } else {
    return `${window.PLAYER_ID}`;
  }
}
function removeUnusedPlayerData(object, isToken = true){
    const unusedPlayerData = isToken 
      ? ['image', 'attacks', 'attunedItems', 'campaign', 'campaignSetting', 'castingInfo', 'classes', 'deathSaveInfo', 'extras', 'immunities', 'level', 'passiveInsight', 'passiveInvestigation', 'passivePerception', 'proficiencyBonus', 'proficiencyGroups', 'race', 'readOnlyUrl', 'resistances', 'senses', 'skills', 'speeds', 'vulnerabilities'] 
      : ['attacks', 'attunedItems', 'campaign', 'campaignSetting', 'classes'];

    for (let i = 0; i < unusedPlayerData.length; i++) {
      delete object[unusedPlayerData[i]];
    }
}
/** @param {string} idOrSheet the playerId or pc.sheet of the pc you're looking for
 * @param {boolean} useDefault whether to return a generic default object if the pc object is not found
 * @return {object} The window.pcs object that matches the idOrSheet */
function find_pc_by_player_id(idOrSheet, useDefault = true) {
  if (idOrSheet === dm_id) {
    return generic_pc_object(true);
  }
  if (!window.pcs) {
    if(is_abovevtt_page())
      noisy_log("window.pcs is undefined");
    return useDefault ? generic_pc_object(false) : undefined;
  }
  const regexStr = `characters/${idOrSheet}$`;
  const regex = new RegExp(regexStr, 'gi');
  const pc = window.pcs.find(pc => pc.sheet.match(regex) || pc.sheet == idOrSheet);
  if (pc) {
    removeUnusedPlayerData(pc, false);
    return pc;
  }
  if (useDefault) {
    return generic_pc_object(false);
  }
  return undefined;
}

async function rebuild_window_pcs() {
  const campaignCharacters = await DDBApi.fetchCampaignCharacterDetails(window.gameId);
  window.pcs = await campaignCharacters.map(characterData => {
    // we are not making a shortcut for `color` because the logic is too complex. See color_from_pc_object for details
    return {
      ...characterData,
      image: characterData.decorations?.avatar?.avatarUrl || characterData.avatarUrl || defaultAvatarUrl,
      sheet: `/profile/${characterData.userId}/characters/${characterData.characterId}`,
      lastSynchronized: Date.now()
    };
  });
}

/**
 * Returns known languages of player's PC
 * @returns {string[]}
 */
function get_my_known_languages() {
  if(is_spectator_page()) return ['Common', 'Telepathy']; //reasonable default
  const pc = find_pc_by_player_id(my_player_id())
  const knownLanguages = pc?.proficiencyGroups.find(g => g.group === "Languages")?.values?.trim().split(/\s*,\s*/gi) ?? [];
  knownLanguages?.push('Telepathy');
  return knownLanguages;
}

// the special string to whisper to spectator screens
const SPECTATOR_WHISPER_ID = "-spectator";

function canHearWhisper(whisper) {
  if(!whisper) return true;
  const myName = is_spectator_page() ? SPECTATOR_WHISPER_ID : window.PLAYER_NAME;
  const myId = is_spectator_page() ? SPECTATOR_WHISPER_ID : `${window.myUser}`
  return (whisper === myName || (Array.isArray(whisper) && whisper.includes(myId)));
}

function update_pc_with_data(playerId, data) {
  if (data.constructor !== Object) {
    console.warn("update_pc_with_data was given invalid data", playerId, data);
    return;
  }
  if(!window.pcs || !window.PC_TOKENS_NEEDING_UPDATES){
    noisy_log(3, 'update_pc_with_data called before window.pcs initialized');
    return;
  }
  const index = window.pcs.findIndex(pc => pc.sheet.includes(playerId));
if (index < 0) {
    console.warn("update_pc_with_data could not find pc with id", playerId);
    return;
  }
  noisy_log(`update_pc_with_data is updating ${playerId} with`, data);
  const pc = window.pcs[index];
  window.pcs[index] = {
    ...pc,
    ...data,
    lastSynchronized: Date.now()
  }
 
  if (!window.PC_TOKENS_NEEDING_UPDATES.includes(playerId)) {
    window.PC_TOKENS_NEEDING_UPDATES.push(playerId);
  }
  debounce_pc_token_update();
}


const debounce_pc_token_update = mydebounce(() => {  
  
  window.PC_TOKENS_NEEDING_UPDATES.forEach((playerId) => {
    const pc = find_pc_by_player_id(playerId, false);
    let token = window.TOKEN_OBJECTS[pc?.sheet];     
    let crossSceneToken = window.all_token_objects[pc?.sheet]; 

    if (token) {
      let currentImage = token.options.imgsrc;
      const newImage = (token.options.alternativeImages == undefined || token.options.alternativeImages?.length == 0) ? pc.image : currentImage;
      const tokenName = token.options.name ?? pc.name;
      const options = $.extend(true, {}, token.options, pc, { imgsrc: newImage, name: tokenName });
      options.conditions = pc.conditions || [];
      removeUnusedPlayerData(options);
      token.hp = pc.hitPointInfo.current; // triggers concentration checks
      token.options.hitPointInfo = pc.hitPointInfo;
      token.options = $.extend(true, {}, options, { left: token.options.left, top: token.options.top });
      if (window.DM) {
        token.place_sync_persist(); // update it on the server
      }
      else {
        token.place(); // update token for players even if dm isn't connected to websocket
      }
     
      if (crossSceneToken && pc) {    
        crossSceneToken = $.extend(true, {}, options);
      } 
    }
    else if (crossSceneToken && pc) {
      let currentImage = crossSceneToken.options.imgsrc;
      const newImage = (crossSceneToken.options.alternativeImages == undefined || crossSceneToken.options.alternativeImages?.length == 0) ? pc.image : currentImage;
      const options = $.extend(true, {}, crossSceneToken.options, pc, { imgsrc: newImage });
      options.conditions = pc.conditions || [];
      removeUnusedPlayerData(options);
      crossSceneToken.hp = pc.hitPointInfo.current; 
      crossSceneToken.options.hitPointInfo = pc.hitPointInfo;
      crossSceneToken.options = $.extend(true, {}, options);
    }
  
  });
  if (window.DM) {
    update_pc_token_rows();
  }
  window.PC_TOKENS_NEEDING_UPDATES = [];
  
},50);

function update_pc_with_api_call(playerId) {
  if (!playerId) {
    noisy_log('update_pc_with_api_call was called without a playerId');
    return;
  }
  if (window.PC_TOKENS_NEEDING_UPDATES.includes(playerId)) {
    noisy_log(`update_pc_with_api_call isn't adding ${playerId} because we're already waiting for debounce_pc_token_update to handle it`);
  } else if (Object.keys(window.PC_NEEDS_API_CALL).includes(playerId)) {
    noisy_log(`update_pc_with_api_call is already waiting planning to call the API to fetch ${playerId}. Nothing to do right now.`);
  } else {
    const pc = find_pc_by_player_id(playerId, false);
    const twoSecondsAgo = new Date(Date.now() - 2000).getTime();
    if (pc && pc.lastSynchronized && pc.lastSynchronized > twoSecondsAgo) {
      noisy_log(`update_pc_with_api_call is not adding ${playerId} to window.PC_NEEDS_API_CALL because it has been updated within the last 2 seconds`);
    } else {
      noisy_log(`update_pc_with_api_call is adding ${playerId} to window.PC_NEEDS_API_CALL`);
      window.PC_NEEDS_API_CALL[playerId] = Date.now();
    }
  }
  if(Object.keys(window.PC_NEEDS_API_CALL).length > 0)
    debounce_fetch_character_from_api();
}

const debounce_fetch_character_from_api = mydebounce(() => {
  const idsAndDates = { ...window.PC_NEEDS_API_CALL }; // make a copy so we can refer to it later
  window.PC_NEEDS_API_CALL = {}; // clear it out in case we get new updates while the API call is active
  const characterIds = Object.keys(idsAndDates);
  noisy_log('debounce_fetch_character_from_api is about to call DDBApi before update_pc_with_data for ', characterIds);
  DDBApi.fetchCharacterDetails(characterIds).then((characterDataCollection) => {
    characterDataCollection.forEach((characterData) => {
      // check if we've synchronized this player data while the API call was active because we don't want to update the PC with stale data
      const lastSynchronized = find_pc_by_player_id(characterData.characterId, false)?.lastSynchronized;
      if (!lastSynchronized || lastSynchronized < idsAndDates[characterData.characterId]) {
        noisy_log('debounce_fetch_character_from_api is about to call update_pc_with_data with', characterData.characterId, characterData);
        update_pc_with_data(characterData.characterId, characterData);
      } else {
        noisy_log(`debounce_fetch_character_from_api is not calling update_pc_with_data for ${characterData.characterId} because ${lastSynchronized} < ${idsAndDates[characterData.characterId]}`);
      }
    });
  });
}, 5000); // wait 5 seconds before making API calls. We don't want to make these calls unless we absolutely have to

async function harvest_game_id() {
  if (is_campaign_page()) {
    const fromPath = window.location.pathname.split("/").pop();
    noisy_log("harvest_game_id found gameId in the url:", fromPath);
    return fromPath;
  }

  if (is_encounters_page()) {
    return window.location.pathname.split("/").pop();;
  }

  if (is_characters_page()) {

    // The "Join MAPS" button on the character sheet uses /games/<id> — this is the current DDB format
    const fromLink = $("[href^='/games/']").attr("href")?.split("/")?.pop();
    if (typeof fromLink === "string" && fromLink.length > 1) {
      return fromLink;
    }

    // we didn't find it on the page so hit the DDB API, and try to pull it from there
    const characterId = window.location.pathname.split("/").pop();
    window.characterData = await DDBApi.fetchCharacter(characterId);
    if (!window.characterData?.campaign){
      throw new Error('Unable to find campaign linked to character. Character may be disabled in the campaign. Otherwise there may be a temporary outage.')
    }
    return window.characterData?.campaign?.id?.toString();
  }

  throw new Error(`harvest_game_id failed to find gameId on ${window.location.href}`);
}

function set_game_id(gameId) {
  window.gameId = gameId;
}

async function harvest_campaign_secret() {

  if (typeof window.gameId !== "string" || window.gameId.length <= 1) {
    if (window.gameId === false){
      return ""; // character is not in a campaign; resolve with "" so set_campaign_secret gets a string, not undefined
    }
    throw new Error("harvest_campaign_secret requires gameId to be set. Make sure you call harvest_game_id first");
  }

  if (is_campaign_page()) {
    // DDB renders this element asynchronously via React — poll until it's populated.
    // Hard timeout guards against background-tab timer throttling where setInterval may stall.
    return new Promise((resolve) => {
      let settled = false;
      let poll; // hoisted so finish() can clearInterval before the first tick races with giveUpTimer

      function finish(joinLink) {
        if (settled) return;
        settled = true;
        clearInterval(poll);
        clearTimeout(giveUpTimer);
        resolve(joinLink);
      }

      let attempts = 0;
      const maxAttempts = 20;
      poll = setInterval(() => {
        if (settled) { clearInterval(poll); return; }
        attempts++;
        const joinLink = $(".ddb-campaigns-invite-primary").text().split("/").pop();
        if (typeof joinLink === "string" && joinLink.length > 0) {
          finish(joinLink);
        } else if (attempts >= maxAttempts) {
          console.warn("harvest_campaign_secret: campaign join link not found on campaign page after polling");
          finish("");
        }
      }, 500);

      const giveUpTimer = setTimeout(() => {
        console.warn("harvest_campaign_secret: campaign page join link timed out (background tab throttling?)");
        finish("");
      }, 11000);
    });
  }

  const secretFromLocalStorage = read_campaign_info(window.gameId);
  if (typeof secretFromLocalStorage === "string" && secretFromLocalStorage.length > 0) {
    noisy_log("harvest_campaign_secret found it in localStorage");
    return secretFromLocalStorage;
  }

  // we don't have it so load up the campaign page and try to grab it from there
  const iframe = $(`<iframe id='campaign-page-iframe'></iframe>`);
  iframe.css({
    "width": "100%",
    "height": "100%",
    "top": "0px",
    "left": "0px",
    "position": "absolute",
    "visibility": "hidden"
  });
  $(document.body).append(iframe);

  return new Promise((resolve) => {
    let settled = false;
    let poll; // hoisted so giveUpTimer and the load handler can both reach it

    function finish(joinLink) {
      if (settled) return;
      settled = true;
      clearInterval(poll);
      clearTimeout(giveUpTimer);
      iframe.remove();
      resolve(joinLink);
    }

    // Safety net for the case where the load event never fires (15s > 20×500ms polling window)
    const giveUpTimer = setTimeout(() => {
      console.warn("harvest_campaign_secret: iframe timed out waiting for campaign page");
      finish("");
    }, 15000);

    iframe.on("load", function (event) {
      // Skip the initial about:blank load that fires when the iframe is first created,
      // and any intermediate blank state during navigation (observed on some Firefox versions).
      if (!this.contentDocument || !this.src || !this.src.includes(`/campaigns/${window.gameId}`)) {
        return;
      }

      // If DDB redirects within the iframe a second load event fires; clear any previous
      // polling loop before starting a new one to prevent concurrent leaked intervals.
      clearInterval(poll);

      // DDB uses React which renders the join link asynchronously after the load event fires.
      // Poll until the element is populated or we run out of attempts (10s window).
      let attempts = 0;
      const maxAttempts = 20;
      poll = setInterval(() => {
        if (settled) { clearInterval(poll); return; }
        attempts++;
        try {
          const joinLink = $(event.target).contents().find(".ddb-campaigns-invite-primary").text().split("/").pop();
          if (typeof joinLink === "string" && joinLink.length > 0) {
            noisy_log("harvest_campaign_secret found it by loading the campaign page in an iframe");
            finish(joinLink);
          } else if (attempts >= maxAttempts) {
            console.warn("harvest_campaign_secret: campaign join link not populated in iframe after polling");
            // Resolve with "" rather than rejecting — callers have no .catch() handler and
            // store_campaign_info silently skips empty secrets.
            finish("");
          }
        } catch(error) {
          console.error("harvest_campaign_secret failed reading iframe content", error);
          finish("");
        }
      }, 500);
    });

    iframe.attr("src", `/campaigns/${window.gameId}`);
  });
}

function set_campaign_secret(campaignSecret) {
  window.CAMPAIGN_SECRET = campaignSecret;
}

function projector_scroll_event(event){
      event.stopImmediatePropagation();
      if($('#projector_toggle.enabled > [class*="is-active"]').length>0){
            let sidebarSize = ($('#hide_rightpanel.point-right').length>0 ? get_sidebar_width() : 0);
            let center = center_of_view(); 


            let zoom = $('#projector_zoom_lock.enabled > [class*="is-active"]').length>0 ? false : window.ZOOM

            tabCommunicationChannel.postMessage({
              msgType: 'projectionScroll',
              x: window.pageXOffset + window.innerWidth/2 - sidebarSize/2,
              y: window.pageYOffset + window.innerHeight/2,
              sceneId: window.CURRENT_SCENE_DATA.id,
              innerHeight: window.innerHeight,
              scrollPercentageY: (window.pageYOffset + window.innerHeight/2) / Math.max( document.body.scrollHeight, document.body.offsetHeight, 
                   document.documentElement.clientHeight, document.documentElement.scrollHeight, document.documentElement.offsetHeight ),
              scrollPercentageX:  (window.pageXOffset + window.innerWidth/2 - sidebarSize/2) / Math.max( document.body.scrollWidth, document.body.offsetWidth, 
                   document.documentElement.clientWidth, document.documentElement.scrollWidth, document.documentElement.offsetWidth ),
              zoom: zoom,
              mapPos: convert_point_from_view_to_map(center.x, center.y, true)
            });
      }
}

/** writes window.gameId and window.CAMPAIGN_SECRET to localStorage for faster retrieval in the future */
function store_campaign_info() {
  const campaignId = window.gameId;
  const campaignSecret = window.CAMPAIGN_SECRET;
  if (typeof campaignId !== "string" || campaignId.length <= 0) return;
  if (typeof campaignSecret !== "string" || campaignSecret.length <= 0) return;
  // save all previous compaign secrets for later restoration
  const previous = read_campaign_info(campaignId);
  if(previous) {
    if(previous === campaignSecret) return; //short circuit - no need to write
    const previousPrevious = localStorage.getItem(`AVTT-CampaignInfo-${campaignId}-previous`) || "";
    localStorage.setItem(`AVTT-CampaignInfo-${campaignId}-previous`, previousPrevious ? `${previous},${previousPrevious}` : previous);
  }
  localStorage.setItem(`AVTT-CampaignInfo-${campaignId}`, campaignSecret);
}

/** @param {string} campaignId the DDB id of the campaign
 * @return {string|undefined} the join link secret if it exists */
function read_campaign_info(campaignId) {
  if (typeof campaignId !== "string" || campaignId.length <= 0) return undefined;
  const cs = localStorage.getItem(`AVTT-CampaignInfo-${campaignId}`);
  if (typeof cs === "string" && cs.length > 0) return cs;
  return undefined;
}

/** @param {string} campaignId the DDB id of the campaign */
function remove_campaign_info(campaignId) {
  localStorage.removeItem(`AVTT-CampaignInfo-${campaignId}`);
  //todo: remove -previous as well?
}

// Low res thumbnails have the form https://www.dndbeyond.com/avatars/thumbnails/17/212/60/60/636377840850178381.jpeg
// Higher res of the same character can be found at  https://www.dndbeyond.com/avatars/17/212/636377840850178381.jpeg
// This is a slightly hacky method of getting the higher resolution image from the url of the thumbnail.
function get_higher_res_url(thumbnailUrl) {
  const thumbnailUrlMatcher = /avatars\/thumbnails\/\d+\/\d+\/\d\d\/\d\d\//;
  if (!thumbnailUrl.match(thumbnailUrlMatcher)) return thumbnailUrl;
  return thumbnailUrl.replace(/\/thumbnails(\/\d+\/\d+\/)\d+\/\d+\//, '$1');
}

/** Finds the id of the campaign in a normalized way that is safe to call from anywhere at any time
 * @returns {String} The id of the DDB campaign we're playing in */
function find_game_id() {
  // this should always exist because we set it right away with harvest_game_id
  if (typeof window.gameId === "string" && window.gameId.length > 1) { // sometimes this gets set to "0" so don't count that as valid
    return window.gameId;
  }

  // this should never happen now that we call `harvest_game_id` on startup
  console.warn("find_game_id does not have a valid window.gameId set yet. Why was harvest_game_id not called? Attempting to find a valid gameId", window.gameId);

  if (is_encounters_page()) {
    if (window.EncounterHandler && window.EncounterHandler.avttEncounter && window.EncounterHandler.avttEncounter.campaign) {
      window.gameId = window.EncounterHandler.avttEncounter.campaign.id;
    } else {
      console.error("Cannot find gameId on encounters page without an API call");
    }
  } else if (is_campaign_page()) {
    window.gameId = window.location.pathname.split("/").pop();
  } else {
    const fromMB = $("#message-broker-client").attr("data-gameId"); // this will return "0" if it's not set
    if (typeof fromMB === "string" && fromMB.length > 1) {
      window.gameId = fromMB;
    } else {
      console.error(`Cannot find a valid gameId on ${window.location.href}; gameId:`, fromMB);
    }
  }

  noisy_log("find_game_id found:", window.gameId);
  return window.gameId;
}
function parse_img(url) {
	if (typeof url !== "string") {
		noisy_log("parse_img is converting", url, "to an empty string");
		return "";
	}
	let retval = url.trim();
	if (retval.startsWith("data:")) {
		console.warn("parse_img is removing a data url because those are not allowed"); 
		return "";
	}
	if (retval.includes("https://drive.google.com") || retval.includes("https://drive.usercontent.google.com")) {
		const match = retval.match(GOOGLE_DRIVE_ID_REGEX);
		if (match) {
			return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w3000`;
		} else if (retval.includes("https://drive.google.com")) {
			// Fallback: split by '/' to get ID
			return `https://drive.google.com/thumbnail?id=${retval.split('/')[5]}&sz=w3000`;
		}
	} else if (retval.startsWith("https://www.googleapis.com/drive/v3/files/")) {
		const fileid = retval.split('files/')[1].split('?')[0];
		return `https://drive.google.com/thumbnail?id=${fileid}&sz=w3000`;
	} else if (retval.includes("dropbox.com")) {
		const splitUrl = url.split('dropbox.com');
		return `https://dl.dropboxusercontent.com${splitUrl[splitUrl.length - 1]}`;
	} else if (retval.includes("https://1drv.ms/")) {
		if (retval.split('/')[4].length !== 1) {
			return `https://api.onedrive.com/v1.0/shares/u!${btoa(url)}/root/content`;
		}
		return retval;
	}
	if (retval.includes("discordapp.com")) {
		return update_old_discord_link(retval);
	}

	return retval;	
}
async function normalize_scene_urls(scenes) {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return [];
  }

  let scenesArray = await Promise.all(
    scenes.map(async (sceneData) => {
      if (sceneData?.itemType === ItemType.Folder) {
        return sceneData;
      }
      delete sceneData.map;
      return Object.assign(sceneData, {
        dm_map: await parse_img(sceneData.dm_map),
        player_map: await parse_img(sceneData.player_map),
      });
    }),
  );

  return scenesArray;
}
async function getAvttStorageUrl(url, highPriority = false){
  return await getFileFromS3(url.replace('above-bucket-not-a-url/', ''), highPriority);
}
async function updateImgSrc(url, container, video, highPriority = true, callback){
  
 
    const handleIntersection = (entries, observer) => {
      entries.forEach(async (entry) => {
        if (!entry.isIntersecting)  return;
        
        const state = window.updateImageState.get(entry.target);
        if(!state) return;

        const targetContainer = $(entry.target);
        let url = state.url;

          if(video == true && url?.includes('onedrive')){
            targetContainer.attr('src', url.replace('embed?', 'download?'));
          }
          else if(url.includes("https://1drv.ms/"))
          {
            if(url.split('/')[4].length == 1){
              url = url;
            }
            else{
              url = "https://api.onedrive.com/v1.0/shares/u!" + btoa(url) + "/root/content";
            }
            targetContainer.attr('src', url);

          }
          else if(url?.includes('google')){
            throttleImgSrc(() => {
              targetContainer.attr('src', parse_img(url));
            })
          }
          else if(url.startsWith('above-bucket-not-a-url'))
          {
            url = await getAvttStorageUrl(url, true)
            targetContainer.attr('src', url);
            if (state.callback && !state.callbackFired) {
              state.callbackFired = true;
              state.callback();
            }
          }
          else{
            url = parse_img(url);
            targetContainer.attr('src', url);
          }
        
        observer.unobserve(entry.target);
        window.updateImageState.delete(entry.target);
        
      });
    };

   
    const options = {
      root: null, // uses the default browser viewport
      rootMargin: '200px 200px 200px 200px',
      threshold: 0.1 // triggers when at least 10% of the image is visible
    };

    if(!window.inViewObserver)
      window.inViewObserver = new IntersectionObserver(handleIntersection, options);
    if(!window.updateImageState)
      window.updateImageState = new WeakMap();

    window.updateImageState.set(container[0], {
      url,
      callback,
      callbackFired: false
    });

    window.inViewObserver.observe(container[0]);
}

async function updateTokenSrc(url, container, video=false){
  url = await parse_img(url)
  if(video == true && url?.includes('onedrive')){
    container.attr('src', url.replace('embed?', 'download?'));
    container.css('background', `url(${url.replace('embed?', 'download?')})`)
  }
  else if(url.includes("https://1drv.ms/"))
  {
    if(url.split('/')[4].length == 1){
      url = url;
    }
    else{
      url = "https://api.onedrive.com/v1.0/shares/u!" + btoa(url) + "/root/content";
    }
    container.attr('src', url);
    container.css('background', `url(${url})`)
  }
  else if(url.startsWith('above-bucket-not-a-url')){
    url = await getAvttStorageUrl(url, true);
    container.attr('src', url);
    container.css('background', `url(${url})`)
  }
  else{
    url = parse_img(url);
    container.attr('src', url);
    container.css('background', `url(${url})`)
  }
  container.find('video').attr('src', url);
}

const throttleGoogleApi = throttledQueue('throttleGoogleApi', 1, 5000); // map throttle
const throttleImgSrc = throttledQueue('throttleImgSrc', 100, 1000);// listing throttle 
const throttleTokenSrc = throttledQueue('throttleTokenSrc', 10, 1000);// token throttle 
const throttleAudioSrc = throttledQueue('throttleAudioSrc', 1, 1000);// audio throttle 

function throttledQueue(
  timeoutName,
  maxRequestsPerInterval,
  interval,
  evenlySpaced = false
) {
  /**
   * If all requests should be evenly spaced, adjust to suit.
   */
  if (evenlySpaced) {
    interval = interval / maxRequestsPerInterval
    maxRequestsPerInterval = 1
  }
  
  if(!window.ThrottleQueueTimeout){
    window.ThrottleQueueTimeout = {};

  }
  if(!window.ThrottleQueueTimeout[timeoutName]){
    window.ThrottleQueueTimeout[timeoutName]={};
  }
  
  window.ThrottleQueueTimeout[timeoutName].queue = [];
  window.ThrottleQueueTimeout[timeoutName].lastIntervalStart = 0
  window.ThrottleQueueTimeout[timeoutName].numRequestsPerInterval = 0
  
  /**
   * Gets called at a set interval to remove items from the queue.
   * This is a self-adjusting timer, since the browser's setTimeout is highly inaccurate.
   */
  const dequeue = () => {
    const intervalEnd = window.ThrottleQueueTimeout[timeoutName].lastIntervalStart + interval
    const now = Date.now()
    /**
     * Adjust the timer if it was called too early.
     */
    if (now < intervalEnd) {
      
      if(window.ThrottleQueueTimeout[timeoutName].timeout !== undefined){
        clearTimeout(window.ThrottleQueueTimeout[timeoutName].timeout)
      }
      window.ThrottleQueueTimeout[timeoutName].timeout = setTimeout(dequeue, intervalEnd - now)
      return
    }
    window.ThrottleQueueTimeout[timeoutName].lastIntervalStart = now
    window.ThrottleQueueTimeout[timeoutName].numRequestsPerInterval = 0
    for (const callback of window.ThrottleQueueTimeout[timeoutName].queue.splice(0, maxRequestsPerInterval)) {
      void callback()
    }
    if (window.ThrottleQueueTimeout[timeoutName].queue.length) {
      window.ThrottleQueueTimeout[timeoutName].timeout = setTimeout(dequeue, interval)
    } else {
      window.ThrottleQueueTimeout[timeoutName].timeout = undefined
    }
  }

  return fn =>
    new Promise((resolve, reject) => {
      const callback = () =>
        Promise.resolve()
          .then(fn)
          .then(resolve)
          .catch(reject)
      const now = Date.now()
      if (window.ThrottleQueueTimeout[timeoutName].timeout === undefined && now - window.ThrottleQueueTimeout[timeoutName].lastIntervalStart > interval) {
        window.ThrottleQueueTimeout[timeoutName].lastIntervalStart = now   
      }
      if (window.ThrottleQueueTimeout[timeoutName].numRequestsPerInterval < maxRequestsPerInterval) {
        window.ThrottleQueueTimeout[timeoutName].numRequestsPerInterval++;
        void callback()
      } else {
        window.ThrottleQueueTimeout[timeoutName].queue.push(callback)
        if (window.ThrottleQueueTimeout[timeoutName].timeout === undefined) {
          window.ThrottleQueueTimeout[timeoutName].timeout = setTimeout(dequeue, window.ThrottleQueueTimeout[timeoutName].lastIntervalStart + interval - now)
        }
      }
    })
}

async function look_for_github_issue(...searchTerms) {
  // fetch issues that have been marked as bugs
  if (!window.githubBugs) {
    window.githubBugs = []; // don't fetch the same list every single time or we could get rate-limited when things go really bad
    const request = await fetch("https://api.github.com/repos/cyruzzo/AboveVTT/issues?per_page=100&state=all", { credentials: "omit" });
    window.githubBugs = await request.json();
  }

  const searchTermStrings = searchTerms.map(ei => {
    if (typeof ei === "object") {
      return JSON.stringify(ei);
    } else {
      return ei?.toString();
    }
  });

  // remove any that have been marked as potential-duplicate
  const filteredIssues = window.githubBugs.filter(issue => !issue.labels.find(l => l.name === "potential-duplicate" || l.name === "released")).reverse();

  // instantiate fuse to fuzzy match parts of the github issues that we just downloaded
  const fuse = new Fuse(filteredIssues, {
    threshold: 0.4,         // we want the matches to be a little closer. Default is 0.6, and the lower the threshold the smaller the variance that's allowed
    includeScore: true,     // we want to know the match score, so we can sort by it after we've merged multiple arrays of search results
    keys: ['title', 'body'] // look at the title and body of each item
  });

  return searchTermStrings
    .filter(st => st) // filter out undefined, and empty strings
    .flatMap(st => {
      // iterate over every search term and collect matching results
      return fuse.search(st)
    })
    .sort((a, b) => {
      // sort by result.score. The lower the score, the more accurate the match
      if (a.score === b.score) return 0;
      return a.score < b.score ? -1 : 1;
    })
    .map(result => {
      // fuse returns a wrapped object, but we want the original object
      return result.item
    })
    .filter((value, index, array) => {
      // Finally we need to remove duplicates
      // Find the first index that matches the current issue.number
      const matchingIndex = array.findIndex(i => i.number === value.number)
      // Only keep this item if it's the first one we've found
      return matchingIndex === index
    });
}
//
/**
 * Add inject button into sidebar.
 *
 * When the user clicks on an item in a character sheet, the details are shown in a sidebar.
 * This will inject a "send to gamelog" button and properly send the pertinent sidebar content to the gamelog.
 * @param {DOMObject} sidebarPaneContent
 */
function inject_sidebar_send_to_gamelog_button(sidebarPaneContent) {
  // we explicitly don't want this to happen in `.ct-game-log-pane` because otherwise it will happen to the injected gamelog messages that we're trying to send here
  noisy_log("inject_sidebar_send_to_gamelog_button")
  let button = $(`<button id='castbutton'">SEND TO GAMELOG</button>`);
  // button.css({
  //  "margin": "10px 0px",
  //  "border": "1px solid #bfccd6",
  //  "border-radius": "4px",
  //  "background-color": "transparent",
  //  "color": "#394b59"
  // });
  button.css({
    "display": "flex",
    "flex-wrap": "wrap",
    "font-family": "Roboto Condensed,Roboto,Helvetica,sans-serif",
    "cursor": "pointer",
    "color": "#838383",
    "line-height": "1",
    "font-weight":" 700",
    "font-size": "12px",
    "text-transform": "uppercase",
    "background-color": "#f2f2f2",
    "margin": "3px 2px",
    "border-radius": "3px",
    "padding": "5px 7px",
    "white-space": "nowrap"
    })
  $(button).hover(
    function () {
      button.css({
          "background-color": "#5d5d5d",
          "color": "#f2f2f2"
      })
    },
    function () {
      button.css({
          "background-color": "#f2f2f2",
          "color": "#5d5d5d"
      })
    }
  );

  sidebarPaneContent.prepend(button);
  button.click(function() {
    // make sure the button grabs dynamically. Don't hold HTML in the button click block because clicking on items back to back will fuck that up

    let sidebar = sidebarPaneContent.closest(".ct-sidebar__portal");
    let toInject = $(`<div style='width: 100%;'></div>`);
    toInject.attr("class", sidebarPaneContent.attr("class")); // set the class on our new element
    toInject.toggleClass('abovevtt-sidebar-injected', true);
    // required
    toInject.append(sidebar.find(".ct-sidebar__header").clone());

    // these are optional, but if they're here, grab them
    toInject.append(sidebarPaneContent.find("[role='list']").clone());
    toInject.append(sidebarPaneContent.find(".ct-spell-detail__level-school").clone());
    toInject.append(sidebarPaneContent.find(".ct-speed-manage-pane__speeds").clone());
    toInject.append(sidebarPaneContent.find(".ct-armor-manage-pane__items").clone());

    if (sidebarPaneContent.find(".ct-creature-pane__block").length > 0) {
      // extras tab creatures need a little extra love
      toInject.append(sidebarPaneContent.find(".ct-creature-pane__block").clone());
      toInject.append(sidebarPaneContent.find(".ct-creature-pane__full-image").clone());
      toInject.find(".ct-sidebar__header").css({
        "margin-left": "20px",
        "margin-right": "20px"
      });
    } else {
      // required... unless it's an extras tab creature
      toInject.append(sidebar.find(".ddbc-html-content").clone());
    }

    // now clean up any edit elements
    toInject.find(".ct-sidebar__header-primary [class*='styles_button']").remove();

    if(is_abovevtt_page()){
      let html = window.MB.encode_message_text(toInject[0].outerHTML);
      data = {
        player: window.PLAYER_NAME,
        img: window.PLAYER_IMG,
        text: html
      };
      window.MB.inject_chat(data);
      notify_gamelog([]);
    }
    else{
      
      tabCommunicationChannel.postMessage({
        msgType: 'SendToGamelog',
        player: window.PLAYER_NAME,
        img: window.PLAYER_IMG,
        text: toInject[0].outerHTML,
        sendTo: window.sendToTab
      });
    }
    
    
    
    
  });
}
function chat_command_error(message = `Invalid roll. Hover the input to see valid formats`) {
  const chatWrapper = $('.chat-text-wrapper');
  const chatTextFocus = $('#chat-text:focus');
  chatTextFocus.addClass("chat-error-shake");
  chatWrapper.attr('data-content', message);
  chatWrapper.addClass('invalidExpression');
  setTimeout(function () {
        chatTextFocus.removeClass("chat-error-shake");
  }, 150);
  setTimeout(function () {
        chatWrapper.removeClass('invalidExpression');
  }, 3000);
}
function find_items_in_cache_by_id_and_name(items = []) {
  const foundItems = [];
  for (let item of items) {
    const cachedItem = window.ITEMS_CACHE.find(ci => ci.id.toString() === item.id.toString() && ci.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').includes(item.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')));
    if (cachedItem) {
      foundItems.push(cachedItem);
    }
  }
  return foundItems;
}
function find_items_in_cache_by_name(names = [], exactMatch = false) {
  names = names.map(name => name.toLowerCase());
  
  if(exactMatch){
    return window.ITEMS_CACHE.filter(ci => names.includes(ci.name.toString().toLowerCase()));
  }
  return window.ITEMS_CACHE.filter(ci => ci.name.toString().toLowerCase().includes(names));
}


class PartyInventoryQueue {
  constructor() {
    this.queue = [];
    this.isProcessing = false;
    this.batchTimer = null;
    this.requestTimeout = null;
  }

  addToQueue(item) {
    this.queue.push(item);
    
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
    }
    
    if (!this.isProcessing) {
      this.batchTimer = setTimeout(() => {
        this.batchTimer = null;
        this.processQueue();
      }, 10);
    }
  }

  processQueue() {
    if (this.isProcessing || this.queue.length === 0) {
       return;
    }

    this.isProcessing = true;
    const item = this.queue.shift();

    this.requestTimeout = setTimeout(() => {
      this.isProcessing = false;
      if (this.queue.length > 0) {
        setTimeout(() => this.processQueue(), 100);
      }
    }, 15000);

    try {
      if (item.type === 'items') {
        add_items_to_party_inventory(item.data);
      } else if (item.type === 'currency') {
        add_currency_to_party_inventory(item.data);
      } else if (item.type === 'customItem') {
        add_custom_item_to_party_inventory(item.data);
      }
    } catch (error) {
      this.isProcessing = false;
      if (this.queue.length > 0) {
        setTimeout(() => this.processQueue(), 100); 
      }
    }
  }

  onResponseReceived() {    
    if (this.requestTimeout) {
      clearTimeout(this.requestTimeout);
      this.requestTimeout = null;
    }

    this.isProcessing = false;
    
    if (this.queue.length > 0) {
      setTimeout(() => this.processQueue(), 100);
    } else {
      if (window.MB) {
        window.MB.sendMessage('character-sheet/item-shared/fulfilled', {});
        if(DDBApi)
          DDBApi.debounceGetPartyInventory();
      }
      else {
        tabCommunicationChannel.postMessage({
          msgType: 'DDBMessage',
          action: 'character-sheet/item-shared/fulfilled',
          data: {},
          sendTo: window.sendToTab
        });
      }
    }
  }
}

window.partyInventoryQueue = new PartyInventoryQueue();

function add_items_to_party_inventory(items = []) {
  const itemIds = Object.keys(items);
  if (itemIds.length === 0) {
    console.warn('add_items_to_party_inventory called with no items');
    return;
  }
  const characterId = window.DM || is_spectator_page() ? parseInt(window.playerUsers[0]?.id) : parseInt(my_player_id());
  const data = { characterId, equipment: [] };
  for (let item of items) {
    const entityId = parseInt(item.id);
    const entityTypeId = parseInt(item.entityTypeId);
    const quantity = parseInt(item.quantity);
    const containerEntityTypeId = 618115330; // campaign inventory enum. See ContainerTypeEnum[ContainerTypeEnum["CAMPAIGN"] on DDB.
    const containerEntityId = parseInt(find_game_id());
    data.equipment.push({
      entityId,
      entityTypeId,
      containerEntityTypeId,
      containerEntityId,
      quantity
    });
  }

  DDBApi.addItemsToPartyInventory(data).then(response => {
    noisy_log('add_items_to_party_inventory response:', response);
    window.partyInventoryQueue.onResponseReceived();
  }).catch(error => {
    console.error('add_items_to_party_inventory error:', error);
    window.partyInventoryQueue.onResponseReceived();
  });

}
function add_custom_item_to_party_inventory(item) {

  if (!item) {
    console.warn('add_items_to_party_inventory called with no items');
    return;
  }
  const characterId = window.DM || is_spectator_page() ? parseInt(window.playerUsers[0]?.id) : parseInt(my_player_id());

 
  const name = item.name ? item.name : 'Custom Item';
  const weight = item.weight ? parseFloat(item.weight) : null;
  const cost = item.cost ? parseFloat(item.cost) : null;
  const notes = item.notes ? item.notes : null;
  const description = item.description ? item.description : null;
  const quantity = parseInt(item.quantity);
  const containerEntityTypeId = 618115330; // campaign inventory enum. See ContainerTypeEnum[ContainerTypeEnum["CAMPAIGN"] on DDB.
  const containerEntityId = parseInt(find_game_id());
  const data = {
    characterId,
    containerEntityTypeId,
    containerEntityId,
    description,
    notes,
    cost,
    weight,
    name,
    quantity,
    partyId: containerEntityId
  };
  

  DDBApi.addCustomItemToPartyInventory(data).then(response => {
    noisy_log('add_custom_item_to_party_inventory response:', response);
    window.partyInventoryQueue.onResponseReceived();
  }).catch(error => {
    console.error('add_custom_item_to_party_inventory error:', error);
    window.partyInventoryQueue.onResponseReceived();
  });

}
function add_currency_to_party_inventory(currency = {cp:0,sp:0,gp:0,ep:0,pp:0}) {
  
  const characterId = window.DM || is_spectator_page() ? parseInt(window.playerUsers[0]?.id) : parseInt(my_player_id());
  const destinationEntityTypeId = 618115330; // campaign inventory enum. See ContainerTypeEnum[ContainerTypeEnum["CAMPAIGN"] on DDB.
  const destinationEntityId = parseInt(find_game_id());
  const data = { characterId, destinationEntityId, destinationEntityTypeId, ...currency };


  DDBApi.addCurrenciesToPartyInventory(data).then(response => {
    noisy_log('add_currency_to_party_inventory response:', response);
    window.partyInventoryQueue.onResponseReceived();
  }).catch(error => {
    console.error('add_currency_to_party_inventory error:', error);
    window.partyInventoryQueue.onResponseReceived();
  });

}
async function fetch_github_issue_comments(issueNumber) {
  const request = await fetch("https://api.github.com/repos/cyruzzo/AboveVTT/issues?labels=bug", { credentials: "omit" });
  const response = await request.json();
  noisy_log(response);
  return response;
}

function open_github_issue(title, body) {
  const url = `https://github.com/cyruzzo/AboveVTT/issues/new?labels=bug&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`
  window.open(url, '_blank');
}

function display_url_embeded(url){
  const encodedUrl = encodeURIComponent(url);
  const src = `${window.EXTENSION_PATH}iframe.html?src=${encodedUrl.replace(/'/g, '%27')}`;
  const iframe = $(`<iframe id='embededFileFrame' data-src='${url}' src='${src}'></iframe>`);
  iframe.css({
    width: 'calc(100% + 2px)',
    height: '100%',
    background: 'var(--background-color, #fff)',
    'border-radius': '0px 0px 5px 5px',
    top: '-1px',
    left: '-1px',
    position: 'relative',
    'border-top': '0px'
  })    
  const path = decodeURIComponent(`embed_${url.split('?')[0].replace(/.*\.com\/\d+\/(.*)/gi, '$1')}`).replaceAll(/\s/gi, '-').replaceAll(/[^\d\w]/gi, '');
  const container = find_or_create_generic_draggable_window(path, '', false, true, '#embededFileFrame', 'min(80%, 1000px)', 'min(80%, 600px)', undefined, undefined, false);
  container.find(`#embededFileFrame`).remove();
  container.append(iframe);
  $('body').append(container);
}

//+++ dialog menus in the style of top level tools
// todo:
// -- more general options for dialog menus (when used beyond send-player buttons)
function dialogMenuOption(rootId, container, opt) {
  if(opt.type === 'hr') {
    $(`<span class="js-popup-decoration">${opt.label || ""}</span>`).appendTo(container);      
  } else {
    const icon = opt.icon ? `<span class="material-symbols-outlined" style="font-size: inherit;">${opt.icon}</span>` : "";
    // hasTooltip style has some layout issues so doing old school for now:
    const button = $(`<button id='${rootId}_${opt.id}' class="js-popup-option" data-id='${opt.id}'>${icon}${opt.label}</button>`);
    if(opt.tooltip) button.attr('title', opt.tooltip)
    //ddbc-tab-options__header-heading
    const callback = opt.callback;
    const closeAfter = opt.closeAfter;
    if(opt.active) button.addClass("js-popup--is-active");
    button.on('click', function (e) {
      const buttonSelectedClasses = "js-popup--is-active"
      $(this).toggleClass(buttonSelectedClasses);
      e.preventDefault()
      if(callback) callback(e);
      if(closeAfter) $(e.target).closest(".js-popup")?.[0]?.close();      
    });
    button.appendTo(container);
  }
}
function createDialogMenu(rootId, options) {
  const dialog = $(`<dialog id="${rootId}" class="js-popup">
  <form method="dialog"><div class="js-popup-options prevent-sidebar-modal-close"/></form></dialog>`);
  const contain = dialog.find('.js-popup-options')[0]
  options.map((opt) => dialogMenuOption(rootId, contain, opt));
  return dialog[0]; //note: return native element, NOT jquery
}
function basic_sanitize_html(html){
  let sanitized = DOMPurify.sanitize(html,{ALLOWED_TAGS: ['iframe', 'video','img','div','p', 'b', 'i', 'button', 'span', 'path', 'polygon', 'rect', 'svg', 'circle', 'a', 'hr', 'ul', 'li', 'ol', 'h3', 'h2', 'h4', 'h1', 'h5', 'h6', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'br', 'input', 'strong', 'em', 'aside'], ADD_ATTR: ['target', 'contenteditable']}); //This array needs to include all HTML elements the extension sends via chat.
  sanitized = sanitized.replace(/(?=([^\S\n]*(?:\n[^\S\n]*){2,}))\1(<)|(>)(?=([^\S\n]*(?:\n[^\S\n]*){2,}))\4/gi, '$2$3').replaceAll(/[\u200B-\u200D\uFEFF]|&(ZeroWidthSpace|#8203|#x200B);/gi, '');
  const template = document.createElement('template');
  template.innerHTML = sanitized;
  Array.from(template.content.childNodes).forEach(node => {
    if (node.nodeType === Node.TEXT_NODE && node.textContent.replace(/[\u200B-\u200D\uFEFF]/g, '').trim()) {
      const paragraph = document.createElement('p');
      node.replaceWith(paragraph);
      paragraph.appendChild(node);
    }
  });
  return template.innerHTML;
}

//turn an element into a menu trigger
function makeDialogMenuTrigger(element, trigger, menuId, createMenu, onShow) {
  const elementId = uuid(); //give it a uuid so we can find it later in menu code
  element.attr('id', elementId);
  element.addClass("js-popup-trigger")
  element.off(trigger).on(trigger, (e) => {
    //create the dialog on first use
    e.preventDefault();
    e.stopPropagation();
    const dialog = $("#"+menuId, e.target.ownerDocument)?.[0] || createMenu(menuId, e.target);
    if(dialog.open) {
      dialog.close();
    } else {
      if(onShow) onShow(e, dialog, elementId); //before show callback

      $(dialog).attr("data-whichbutton", elementId) //remember who triggered
      const rect = $(e.target)[0].getBoundingClientRect();
      const menuRect = {height: $(dialog).height(), width:  $(dialog).width()};
      const winW = e.target.ownerDocument.defaultView.innerWidth;
      const winH = e.target.ownerDocument.defaultView.innerHeight;
      const top = Math.max(10, (rect.bottom + menuRect.height > winH) 
        ? rect.top - menuRect.height 
        : rect.bottom);
      const left = Math.max(10, (rect.left + menuRect.width > winW) 
        ? winW - menuRect.width - 10 
        : rect.left);      
      $(dialog).css({
        position: 'fixed', // Stays put during scroll
        top: top + 'px',
        left: left + 'px',
      });
      dialog.show(); 

    }
  });
  return element;
}

function dialogCloser(e, force) {
  e.target.ownerDocument.querySelectorAll('dialog.js-popup[open]').forEach(menu => {
    const isClickInside = menu.contains(e.target);
    const isTriggerClick = e.target.closest('.js-popup-trigger');
    const isClickOnChild = menu.contains(e.target);
    if (!isClickInside && !isTriggerClick && !isClickOnChild || force) menu.close();
  });
}
function addDialogCloser(element) {
  const doc = element.ownerDocument;
  //even tho named function so multiple event listeners shouldn't happen
  //attempt to optimize
  if (doc._hasDialogCloser) return;
  doc.addEventListener('mousedown', dialogCloser);
  doc._hasDialogCloser = true;
}

function sendPopElement(element, whisper) {
  const what = element.find("img, video, .magnify, .monster-image");
  const src = what.find('source').length>0 ? what.find('source').attr('src') : what.attr("src");
  const video = what.prop('nodeName') === 'VIDEO';  
  if(src) {
    const msg = { src, timed: 10000, from: window.PLAYER_ID, type: video ? "iframe" : "image" };
    if(whisper) msg.whisper = whisper;
    window.MB.sendMessage('custom/myVTT/Popup',  msg);
  } else {
    console.error("Could not find image to pop", src);
  }
}

async function ensureTokenMonsterData(tokens) {
  const monsterIds = [...new Set(tokens
    .filter(token => typeof token.options.monster === 'number' && token.options.itemType === 'monster')
    .map(token => token.options.monster)
    .filter(monsterId => cached_monster_items[monsterId] === undefined))];
  if (monsterIds.length > 0) {
    await new Promise(resolve => fetch_and_cache_monsters(monsterIds, resolve));
  }
}
async function getTokenPopupItem(token) {
  let src = token.options.imgsrc.startsWith('above-bucket-not-a-url')
    ? await getAvttStorageUrl(token.options.imgsrc)
    : token.options.imgsrc;
  const video = token.options.videoToken == true || ['.mp4', '.webm', '.m4v'].some(extension => src.includes(extension));
  if (video){
    return {
      src: `${window.EXTENSION_PATH}iframe.html?src=${encodeURIComponent(src).replace(/'/g, '%27')}`,
      type: 'iframe'
    };
  } 

  if (typeof token.options.monster === 'number' && token.options.itemType === 'monster') {
    await ensureTokenMonsterData([token]);
    const monsterData = cached_monster_items[token.options.monster]?.monsterData;
    const useMonsterAvatars = monsterData &&
      (token.options.alternativeImages?.length === 0 || token.options.imgsrc === monsterData.avatarUrl);
    if (useMonsterAvatars) {
      const candidates = [monsterData.largeAvatarUrl];
      if (monsterData.largeAvatarUrl) {
        const parts = monsterData.largeAvatarUrl.split('/');
        if (parts.length >= 3) {
          parts[parts.length - 2] = '1000';
          parts[parts.length - 3] = '1000';
          candidates.push(parts.join('/')); // builds into /1000/1000/avatar.jpg
        }
      }
      candidates.push(monsterData.avatarUrl, monsterData.basicAvatarUrl);
      for (const candidate of [...new Set(candidates.filter(Boolean))]) {
        src = candidate;
        const loaded = await new Promise(resolve => {
          const image = new Image();
          image.onload = () => resolve(true);
          image.onerror = () => resolve(false);
          image.src = candidate;
        });
        if (loaded) break;
      }
    }
  }
  return { src, type: 'image' };
}

function sendClonedElement(element, whisper) {
  const targetBlock = $(element).clone();
  targetBlock.find('button.block-send-to-game-log').remove();
  targetBlock.find('img, video').removeAttr('width height style').toggleClass('magnify', true);
  const video = targetBlock.find('video');

  if(video) {
    const videoElements = targetBlock.find('video');
    for(let i=0; i<videoElements.length; i++){
      const videoElement = videoElements[i];
      const source = $(videoElement).find('source');
      const src = source.length>0 ? source.attr('src') : $(videoElement).attr('src');
      source.remove();
      $(videoElement).attr({muted:'muted', disableRemotePlayback: true, src:src, href:src});
    }
  }
  send_html_to_gamelog(`<p>${targetBlock[0].outerHTML}</p>`, whisper);
}

function createSendPlayerMenu(menuId, target) {
  // If campaign changes then will need to remove and re-create menu
  const callback_with_selection = (e, verb) => {
    const dialog = $(e.target).closest(".js-popup")?.[0];      
    const options = $(e.target).closest(".js-popup-options")?.[0];
    const selected = $(options).find('.js-popup--is-active').map((i, el) => el.getAttribute('data-id')).get().filter((a)=> !a.startsWith('_'));
    const theTriggeringButton = $(`button#${$(dialog).attr("data-whichbutton")}`, e.target.ownerDocument);
    //todo: if selected is everyone then use undefined here:
    ((verb === 'pop') ? sendPopElement : sendClonedElement)(theTriggeringButton.parent(), selected);
    $(e.target).removeClass('js-popup--is-active');
  };
  const toggle_everyone = (e, skipCount) => {
    $(e.target).removeClass('js-popup--is-active');    
    const options = $(e.target).closest(".js-popup-options");
    const selected = $(options).find('.js-popup--is-active');
    if(selected.length === 0) {
      options.children().slice(skipCount+1).toggleClass('js-popup--is-active');
    } else {
      selected.toggleClass('js-popup--is-active');      
    }
  }
  const users = [...new Map(window.playerUsers.map(p => [p.userId, {id: p.userId, label: p.userName, active: true}])).values(), { id: SPECTATOR_WHISPER_ID, label: "-Spectator-", active: true}];
  const menu = createDialogMenu(menuId, [
    { id: "_send", label: "Send To Log", callback: (e) => callback_with_selection(e, "send"), icon: "login", tooltip: "Send to Gamelog of selected users", closeAfter: true},
    { id: "_pop", label: "Popup", icon: "toast", callback: (e) => callback_with_selection(e, "pop"), tooltip: "Popup a momentary image for selected users", closeAfter: true },
    { id: "_everyone", label: "Toggle All", icon: "toggle_on", callback: (e) => toggle_everyone(e, 3), tooltip: "Toggle user buttons below"},
    { type: "hr", label: "Users" },
    ...users
  ]);
  $(target).closest('body').append(menu);
  addDialogCloser(target);
  return menu;
}

function setPlayerButtonSetPopupStatus(e, dialog, buttonId) {
  const hasPopupOption = $(`button#${buttonId}`, e.target.ownerDocument).attr("data-haspopup");
  $("#send-player-menu__pop", e.target.ownerDocument).css("display", hasPopupOption ? "" : "none"); 
}
function createSendPlayerButton(parent, icon, hasPopupOption=false ) {
  const element = $(`<button width="200px" height="200px"> <span class="material-symbols-outlined">${icon}</span></button>`);
  const button = makeDialogMenuTrigger(element, 'contextmenu', "send-player-menu", createSendPlayerMenu, setPlayerButtonSetPopupStatus);
  button.off('click').on('click', (e)=> {
    e.preventDefault();
    e.stopPropagation();
    sendClonedElement($(e.target).closest("button").parent());
  });
  if(hasPopupOption) button.attr("data-haspopup", "1");
  button.addClass("block-send-to-game-log");
  return button;
}
//-end- dialog menus 

function find_or_create_generic_draggable_window(id, titleBarText, addLoadingIndicator = true, addPopoutButton = false, popoutSelector=``, width='80%', height='80%', top='10%', left='10%', showSlow = true, cancelClasses='', hideOnX = false, alwaysDisplayTitle = false, onCloseCallback = () => {}, bringToFront = true) {
  noisy_log(`find_or_create_generic_draggable_window id: ${id}, titleBarText: ${titleBarText}, addLoadingIndicator: ${addLoadingIndicator}, addPopoutButton: ${addPopoutButton}`);

  const existing = $(`[id="${id.replace('#', '')}"]`);
  if (existing.length > 0) {
    return existing;
  }

  const container = $(`<div class="resize_drag_window" id="${id}"></div>`);
  container.css({
    "left": left,
    "top": top,
    "max-width": "100%",
    "max-height": "100%",
    "position": "fixed",
    "height": height,
    "width": width,
    "z-index": "110000",
    "display": "none"
  });

  $("#site").append(container);

  if (addLoadingIndicator) {
    const loadingIndicator = build_combat_tracker_loading_indicator(`Loading ${titleBarText}`)

    container.append(loadingIndicator);
    loadingIndicator.css({
      'height': 'calc(100% - 26px)',
      'width': 'calc(100% - 4px)',
      'top': '24px',
      'left': '2px',
    });
    loadingIndicator.find('svg').css({
      "top": "25px",
      "margin": '0px',
      "max-height": "calc(100% - 25px)"
    });
  }
  if(showSlow){
    container.show("slow");
  }
  else{
    container.show();
  }
  container.resize(function(e) {
    e.stopPropagation();
  });

  const titleBar = $("<div class='title_bar restored'></div>");
  container.append(titleBar);

  /*Set draggable and resizeable on monster sheets for players. Allow dragging and resizing through iFrames by covering them to avoid mouse interaction*/
  const close_title_button = $(`<div class="title_bar_close_button"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="rotate(-45 50 50)"><rect></rect></g><g transform="rotate(45 50 50)"><rect></rect></g></svg></div>`);
  titleBar.append(close_title_button);
  close_title_button.on("click.close", function (event) {
    if(hideOnX){
      $(event.currentTarget).closest('.resize_drag_window').hide();
    }
    else{
      onCloseCallback();
      close_and_cleanup_generic_draggable_window($(event.currentTarget).closest('.resize_drag_window').attr('id'));
    }

  });

  if (addPopoutButton) {
    let popoutButton = $(`<div class="popout-button"><svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 0 24 24" width="18px" fill="#000000"><path d="M0 0h24v24H0V0z" fill="none"/><path d="M18 19H6c-.55 0-1-.45-1-1V6c0-.55.45-1 1-1h5c.55 0 1-.45 1-1s-.45-1-1-1H5c-1.11 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-6c0-.55-.45-1-1-1s-1 .45-1 1v5c0 .55-.45 1-1 1zM14 4c0 .55.45 1 1 1h2.59l-9.13 9.13c-.39.39-.39 1.02 0 1.41.39.39 1.02.39 1.41 0L19 6.41V9c0 .55.45 1 1 1s1-.45 1-1V4c0-.55-.45-1-1-1h-5c-.55 0-1 .45-1 1z"/></svg></div>`);
    titleBar.append(popoutButton);
    popoutButton.off('click.popout').on('click.popout', function(event){
      if($(popoutSelector).is("iframe")){
        
        const name = titleBarText.replace(/(\r\n|\n|\r)/gm, "").trim();
        const params = `scrollbars=no,resizable=yes,status=no,location=no,toolbar=no,menubar=no,
      width=${container.width()},height=${container.height()},left=100,top=100`;
        let iframeSrc = $(popoutSelector).attr('data-src');
        if (!iframeSrc){
          iframeSrc = $(popoutSelector).attr('src').replace('https://www.dndbeyond.com', '');
          childWindows[name] = window.open(`https://dndbeyond.com${iframeSrc}`, '_blank', params);
        } else{
          childWindows[name] = window.open(iframeSrc, '_blank', params);
        }
          
        close_title_button.click();
        childWindows[name].onbeforeunload = function(){
          closePopout(name);
        }
        function checkTitle() {
          if(childWindows[name].document && childWindows[name].document?.title != name){    
            childWindows[name].document.title = name; 
            setTimeout(checkTitle, 1000); 
          }
        } 
        checkTitle();
      }
      else{
        popoutWindow(titleBarText, $(popoutSelector), container.width(), container.height());
      }
      $(event.currentTarget).closest('.resize_drag_window').hide();
    })
  }

  container.addClass("moveableWindow");

  container.resizable({
    addClasses: false,
    handles: "all",
    containment: "#windowContainment",
    start: function (event, ui) {
      $(event.currentTarget).append($('<div class="iframeResizeCover"></div>'));
    },
    stop: function (event, ui) {
      $('.iframeResizeCover').remove();
    },
    minWidth: 200,
    minHeight: 200
  });
  frame_z_index_when_click(container, true);

  container.draggable({
    addClasses: false,
    scroll: false,
    containment: "#windowContainment",
    distance: 5,
    start: function(event, ui) {
      $(event.currentTarget).append($('<div class="iframeResizeCover"></div>'));
    },
    stop: function(event, ui) {
      $('.iframeResizeCover').remove();
    },
    cancel: cancelClasses ? `${cancelClasses}, select, .avtt-statblock-buffs, .avtt-note-roll-controls` : 'input, textarea, button, select, option, .avtt-statblock-buffs, .avtt-note-roll-controls'
  });
  if(alwaysDisplayTitle)
    titleBar.prepend(`<div class="title_bar_text">${titleBarText}</div>`);
  titleBar.on('dblclick', function(event) {
    const titleBar = $(event.currentTarget);
    if (titleBar.hasClass("restored")) {
      titleBar.data("prev-height", titleBar.height());
      titleBar.data("prev-width", titleBar.width() - 3);
      container.data("prev-top", container.css("top"));
      container.data("prev-left", container.css("left"));
      if(container.find('#sourceChapterIframe').length>0){
          container.data("prev-scroll", $('#sourceChapterIframe')[0].contentWindow.scrollY);
      }  
      container.css("top", container.data("prev-minimized-top"));
      container.css("left", container.data("prev-minimized-left"));
      container.data('prev-height', container.css('height'));
      container.data('prev-width', container.css('width'));

      container.height(23);
      container.width(200);

      titleBar.addClass("minimized");
      titleBar.removeClass("restored");
      if (!alwaysDisplayTitle)
        titleBar.prepend(`<div class="title_bar_text">${titleBarText}</div>`);
    } else if(titleBar.hasClass("minimized")) {
      container.data("prev-minimized-top", container.css("top"));
      container.data("prev-minimized-left", container.css("left"));
      container.height(container.data('prev-height'));
      container.width(container.data('prev-width'));
      container.css("top", container.data("prev-top"));
      container.css("left", container.data("prev-left"));
      titleBar.addClass("restored");
      titleBar.removeClass("minimized");
      if (!alwaysDisplayTitle)
        titleBar.find(".title_bar_text").remove();
      if(container.find('#sourceChapterIframe').length>0){
        $('#sourceChapterIframe')[0].contentWindow.scrollTo(0, container.data("prev-scroll"));
      }
  
    }
  });

  return container;
}

function close_and_cleanup_generic_draggable_window(id) {
  const container = $(`[id="${id.replace('#', '')}"]`);
  container.off('dblclick');
  container.off('mousedown');
  container.draggable('destroy');
  container.resizable('destroy');
  container.find('.title_bar_close_button').off('click');
  container.find('.popout-button').off('click');
  container.remove();
} 
/** Buffs whose `replaceType` selectors only exist on the character sheet, remapped onto the
 * `data-actiontype` of stat block roll buttons.  */
const TOKEN_BUFF_TARGETS = Object.freeze({
    'Invisible': { 'check': ['initiative'] },
    'Restrained': { 'save': ['dex'] },
    'Rage': { 'check': ['str', 'athletics'], 'save': ['str'] },
    'Pass Without a Trace': { 'check': ['stealth'] },
    'Mark of Detection': { 'check': ['investigation', 'insight'] },
    'Mark of Finding': { 'check': ['perception', 'survival'] },
    'Mark of Handling': { 'check': ['nature', 'animal handling'] },
    'Mark of Healing': { 'check': ['medicine', 'herbalism kit'] },
    'Mark of Hospitality': { 'check': ['persuasion', "brewer's supplies", "cook's utensils"] },
    'Mark of Making': { 'check': ['arcana', "artisan's tools"] },
    'Mark of Passage': { 'check': ['athletics', 'acrobatics'] },
    'Mark of Scribing': { 'check': ['history', "calligrapher's supplies"] },
    'Mark of Sentinel': { 'check': ['insight', 'perception'] },
    'Mark of Shadow': { 'check': ['stealth', 'performance'] },
    'Mark of Storm': { 'check': ['acrobatics', "navigator's tools"] },
    'Mark of Warding': { 'check': ['investigation', "thieves' tools"] },
    'Arcane Eloquence': { 'check': ['deception', 'intimidation', 'persuasion'] },
    'Arcane Undertaker': { 'check': ['history', 'medicine'] },
});

const buffsDebuffs = {
  "Bane": {
      "tohit": "-d4",
      "dmg": "0",
      "save": "-d4",
      "check": "0",
      "type": "spell",
	  "condition": "Baned",
  },
  "Bless": {
      "tohit": "+d4",
      "dmg": "0",
      "save": "+d4",
      "check": "0",
      "type": "spell",
	  "condition": "Blessed",
  },
  
  "Exhaustion": {
    "condition": "Exhaustion",
    "multiOptions": {
      "-2": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /^1d20/gi,
        "newRoll": '1d20-2',
      },
      "-4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /^1d20/gi,
        "newRoll": '1d20-4',
      },
      "-6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /^1d20/gi,
        "newRoll": '1d20-6',
      },
      "-8": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /^1d20/gi,
        "newRoll": '1d20-8',
      },
      "-10": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /^1d20/gi,
        "newRoll": '1d20-10',
      }
    },
    "type": "2024condition",
  },
  "Blinded": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /^1d20/gi,
    "replaceType": {
      "tohit": "button",
    },
    "newRoll": '2d20kl1',
    "type": "2024condition",
	"condition": "Blinded",
  },
  "Frightened": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /^1d20/gi,
    "replaceType": {
      "tohit": "button",
      "check": "button",
    },
    "newRoll": '2d20kl1',
    "type": "2024condition",
	"condition": "Frightened",
  },
  "Invisible": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /^1d20/gi,
    "replaceType": {
      "tohit": "button",
      "check": ".ct-combat__summary-group--initiative button",
    },
    "newRoll": '2d20kl1',
    "type": "2024condition",
	"condition": "Invisible"
  },
  "Poisoned": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /^1d20/gi,
    "replaceType": {
      "tohit": "button",
      "check": "button",
    },
    "newRoll": '2d20kl1',
    "type": "2024condition",
	"condition": "Poisoned",
  },
  "Prone": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /^1d20/gi,
    "replaceType": {
      "tohit": "button",
    },
    "newRoll": '2d20kl1',
    "type": "2024condition",
	"condition": "Prone",
  },
  "Restrained" :{
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /^1d20/gi,
    "replaceType": {
      "tohit": "button",
      "save": '.ddbc-saving-throws-summary__ability--dex' 
    },
    "newRoll": '2d20kl1',
    "type": "2024condition",
	"condition": "Restrained",
  },
  "Rage": {
    "multiOptions": {
      "+2": {
        "tohit": "0",
        "dmg": "+2",
        "save": "0",
        "check": "0",
        "replace": /^1d20/gi,
        "replaceType": {
          "check": '.ct-skills__item:has(.ct-skills__col--stat:contains("STR")), .ddbc-ability-summary .ddbc-ability-summary__abbr:contains("str")', 
          "save": '.ddbc-saving-throws-summary__ability--str' 
        },
        "newRoll": '2d20kh1',
      },
      "+3": {
        "tohit": "0",
        "dmg": "+3",
        "save": "0",
        "check": "0",
        "replace": /^1d20/gi,
        "replaceType": {
          "check": '.ct-skills__item:has(.ct-skills__col--stat:contains("STR")), .ddbc-ability-summary .ddbc-ability-summary__abbr:contains("str")', 
          "save": '.ddbc-saving-throws-summary__ability--str' 
        },
        "newRoll": '2d20kh1',
      },
      "+4": {
        "tohit": "0",
        "dmg": "+4",
        "save": "0",
        "check": "0",
        "replace": /^1d20/gi,
        "replaceType": {
          "check": '.ct-skills__item:has(.ct-skills__col--stat:contains("STR")), .ddbc-ability-summary .ddbc-ability-summary__abbr:contains("str")', 
          "save": '.ddbc-saving-throws-summary__ability--str' 
        },
        "newRoll": '2d20kh1',
      },
    },
    "type": "class",
    "class": "barbarian",
    "condition": "Rage",
  },
  "Sneak Attack": {
    "multiOptions": {
      "+1d6": {
        "tohit": "0",
        "dmg": "+1d6",
        "save": "0",
        "check": "0",
      },
      "+2d6": {
        "tohit": "0",
        "dmg": "+2d6",
        "save": "0",
        "check": "0",
      },
      "+3d6": {
        "tohit": "0",
        "dmg": "+3d6",
        "save": "0",
        "check": "0",
      },
      "+4d6": {
        "tohit": "0",
        "dmg": "+4d6",
        "save": "0",
        "check": "0",
      },
      "+5d6": {
        "tohit": "0",
        "dmg": "+5d6",
        "save": "0",
        "check": "0",
      },
      "+6d6": {
        "tohit": "0",
        "dmg": "+6d6",
        "save": "0",
        "check": "0",
      },
      "+7d6": {
        "tohit": "0",
        "dmg": "+7d6",
        "save": "0",
        "check": "0",
      },
      "+8d6": {
        "tohit": "0",
        "dmg": "+8d6",
        "save": "0",
        "check": "0",
      },
      "+9d6": {
        "tohit": "0",
        "dmg": "+9d6",
        "save": "0",
        "check": "0",
      },
      "+10d6": {
        "tohit": "0",
        "dmg": "+10d6",
        "save": "0",
        "check": "0",
      },
    },
    "type": "class",
    "class": "rogue",
    "condition": "Sneak Attack",
  },
  "Elemental Cleaver": {
    "multiOptions": {
      "1d6": {
        "tohit": "0",
        "dmg": "+d6",
        "save": "0",
        "check": "0"
      },
      "2d6": {
        "tohit": "0",
        "dmg": "+2d6",
        "save": "0",
        "check": "0"
      },
    },
    "type": "class",
    "class": "barbarian",
  },
  "Luck": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /1d20/gi,
    "newRoll": '1d20ro=1',
    "type": "species",
    "species": "halfling",
  },
  "Great Weapon Master (2024)": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "type": "feat",
    "replace": /(.)$/gi,//last character
    "replaceType": {
      "dmg": '[class*="styles_attack"]:has(.ddbc-note-components__component:contains("Heavy"))' //looks for Heavy trait in item note
    },
    "newRoll": '$1+PB', //add proficiency
  },
  "Reroll damage 1's": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /(\d+d\d+)/gi,
    "replaceType": {
      "dmg": 'button' 
    },
    "newRoll": '$1ro<2',//reroll 1
    "type": "feat",
  },
  "Healer (2024) reroll 1's": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /(\d+d\d+)/gi,
    "replaceType": {
      "heal": 'button'
    },
    "newRoll": '$1ro<2',//reroll 1
    "type": "feat",
  },
  "Triage Expert": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /(\d+)(d\d+)/i,
    "replaceType": {
      "heal": 'button'
    },
    "newRoll": function(m){
      const match = m.match(/(\d+)(d\d+)/i)
      return `${1+parseInt(match[1])}${match[2]}kh${parseInt(match[1])}`
    },
    "type": "feat",
 
  },
  "Elixir of Boldness": {
    "tohit": "+d4",
    "dmg": "0",
    "save": "+d4",
    "check": "0",
    "type": "class",
    "class": "artificer",
  },
  "Call the Hunt": {
    "tohit": "0",
    "dmg": "+d6",
    "save": "0",
    "check": "0",
    "type": "class",
    "class": "barbarian",
  },
  "Cosmic Omen":{
    "multiOptions": {
      "Weal": {
        "tohit": "+d6",
        "dmg": "0",
        "save": "+d6",
        "check": "+d6"
      },
      "Woe": {
        "tohit": "+d6",
        "dmg": "0",
        "save": "+d6",
        "check": "+d6"
      },
    },
    "type": "class",
    "class": "druid",
  },
  "Giant’s Might": {
    "multiOptions": {
      "1d6": {
        "tohit": "0",
        "dmg": "+d6",
        "save": "0",
        "check": "0"
      },
      "1d8": {
        "tohit": "0",
        "dmg": "+d8",
        "save": "0",
        "check": "0"
      },
      "1d10": {
        "tohit": "0",
        "dmg": "+1d10",
        "save": "0",
        "check": "0"
      },
    },
    "type": "class",
    "class": "fighter",
  },
  "-5 to hit, +10 damage":  {
    "tohit": "-5",
    "dmg": "+10",
    "save": "0",
    "check": "0",
    "type": "feat"
  },
  "Guidance": {
      "tohit": "0",
      "dmg": "0",
      "save": "0",
      "check": "+d4",
      "type": "spell"
  },
  "Enlarge": {
      "tohit": "0",
      "dmg": "+d4",
      "save": "0",
      "check": "0",
      "type": "spell"
  },
  "Reduce": {
      "tohit": "0",
      "dmg": "-d4",
      "save": "0",
      "check": "0",
      "type": "spell"
  },
  "Magic Weapon": {
    "multiOptions": {
      "+1": {
        "tohit": "+1",
        "dmg": "+1",
        "save": "0",
        "check": "0"
      },
      "+2": {
        "tohit": "+2",
        "dmg": "+2",
        "save": "0",
        "check": "0"
      },
      "+3": {
        "tohit": "+3",
        "dmg": "+3",
        "save": "0",
        "check": "0"
      },
    },
    "type": "spell"
  },
  "Hunter's Mark": {
    "multiOptions": {
	  "+d6": {
        "tohit": "0",
        "dmg": "+d6",
        "save": "0",
        "check": "0"
	  },
	  "+d10": {
        "tohit": "0",
        "dmg": "+d10",
        "save": "0",
        "check": "0"
	  },
	},
    "type": "spell"
  },
  "Hex": {
      "tohit": "0",
      "dmg": "+d6",
      "save": "0",
      "check": "0",
      "type": "spell"
  },
  "Foresight": {
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /^1d20/gi,
    "newRoll": '2d20kh1',
    "type": "spell"
  },
  "Hexblade's Curse": {
      "tohit": "0",
      "dmg": "+PB",
      "save": "0",
      "check": "0",
      "type": "class",
      "class": "warlock"
  },
  "Symbiotic Entity": {
      "tohit": "0",
      "dmg": "+d6",
      "save": "0",
      "check": "0",
      "type": "class",
      "class": "druid"
  },
  "Strike of the Giants": {
    "multiOptions": {
      "Cloud": {
        "tohit": "0",
        "dmg": "+1d4",
        "save": "0",
        "check": "0"
      },
      "Fire": {
        "tohit": "0",
        "dmg": "+1d10",
        "save": "0",
        "check": "0"
      },
      "Other": {
        "tohit": "0",
        "dmg": "+1d6",
        "save": "0",
        "check": "0"
      },
    },
    "type": "feat"
  },
  "Gift of the Chromatic Dragon": {
    "tohit": "0",
    "dmg": "+d4",
    "save": "0",
    "check": "0",
    "type": "feat"
  },
  "Emboldening Bond": {
    "tohit": "+d4",
    "dmg": "0",
    "save": "+d4",
    "check": "+d4",
    "type": "class",
    "class": "cleric"
  },
  "Divine Strike": {
    "multiOptions": {
      "1d8": {
        "tohit": "0",
        "dmg": "+1d8",
        "save": "0",
        "check": "0"
      },
      "2d8": {
        "tohit": "0",
        "dmg": "+2d8",
        "save": "0",
        "check": "0"
      },
    },
    "type": "class",
    "class": "cleric"
  },
  "Divine Favor": {
      "tohit": "0",
      "dmg": "+d4",
      "save": "0",
      "check": "0",
      "type": "spell"
  },
  "Radiant Strikes (Improved Divine Smite)": {
    "tohit": "0",
    "dmg": "+d8",
    "save": "0",
    "check": "0",
    "type": "class",
    "class": "paladin"
  },
  "Crusader's Mantle": {
      "tohit": "0",
      "dmg": "+d4",
      "save": "0",
      "check": "0",
      "type": "spell"
  },
  "Holy Weapon": {
      "tohit": "0",
      "dmg": "+2d8",
      "save": "0",
      "check": "0",
      "type": "spell"
  },
  "Tenser's Transformation": {
      "tohit": "0",
      "dmg": "+2d12",
      "save": "0",
      "check": "0",
      "type": "spell"
  },
  "Fount of Moonlight": {
      "tohit": "0",
      "dmg": "+2d6",
      "save": "0",
      "check": "0",
      "type": "spell"
  },
  "Spirit Shroud": {
      "multiOptions": {
		  "1d8": {
			"tohit": "0",
			"dmg": "+1d8",
			"save": "0",
			"check": "0",
		  },
		  "2d8": {
			"tohit": "0",
			"dmg": "+2d8",
			"save": "0",
			"check": "0",
		  },
		  "3d8": {
			"tohit": "0",
			"dmg": "+3d8",
			"save": "0",
			"check": "0",
		  },
		  "4d8": {
			"tohit": "0",
			"dmg": "+4d8",
			"save": "0",
			"check": "0",
		  },
  	  },
      "type": "spell"
  },
  "Conjure Minor Elementals": {
      "multiOptions": {
		  "2d8": {
			"tohit": "0",
			"dmg": "+2d8",
			"save": "0",
			"check": "0",
		  },
		  "3d8": {
			"tohit": "0",
			"dmg": "+3d8",
			"save": "0",
			"check": "0",
		  },
		  "4d8": {
			"tohit": "0",
			"dmg": "+4d8",
			"save": "0",
			"check": "0",
		  },
		  "5d8": {
			"tohit": "0",
			"dmg": "+5d8",
			"save": "0",
			"check": "0",
		  },
		  "6d8": {
			"tohit": "0",
			"dmg": "+6d8",
			"save": "0",
			"check": "0",
		  },
		  "7d8": {
			"tohit": "0",
			"dmg": "+7d8",
			"save": "0",
			"check": "0",
		  },
  	  },
      "type": "spell"
  },
  "Synaptic Static": {
      "tohit": "-d6",
      "dmg": "0",
      "save": "0",
      "check": "-d6",
      "type": "spell"
  },
  "Trance of Order": {
      "tohit": "0",
      "dmg": "0",
      "save": "0",
      "check": "0",
      "replace": /1d20/gi,
      "newRoll": '1d20min10',
      "type": "sorcerer"
  },
  "Reliable Talent": {
      "tohit": "0",
      "dmg": "0",
      "save": "0",
      "check": "0",
      "replace": /1d20/gi,
      "replaceType": {
        "check": '.ct-skills__item:has(.ct-skills__col--proficiency>:is([aria-label="Expert"], [aria-label="Proficient"]))' //looks for proficient or expertise class before a check
      },
      "newRoll": '1d20min10',
      "type": "class",
      "class": "rogue",
  },
  "Pass Without a Trace":{
    "tohit": "0",
    "dmg": "0",
    "save": "0",
    "check": "0",
    "replace": /^1d20/gi,
    "replaceType": {
      "check": '.ct-skills__item:contains("Stealth")' //looks for stealth
    },
    "newRoll": '1d20+10',
    "type": "spell",
  },
  "Mark of Detection":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": '.ct-skills__item:contains("Investigation"), .ct-skills__item:contains("Insight")' 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": '.ct-skills__item:contains("Investigation"), .ct-skills__item:contains("Insight")' 
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Finding":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": '.ct-skills__item:contains("Perception"), .ct-skills__item:contains("Survival")' 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": '.ct-skills__item:contains("Perception"), .ct-skills__item:contains("Survival")' 
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Handling":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": '.ct-skills__item:contains("Nature"), .ct-skills__item:contains("Animal Handling")' 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": '.ct-skills__item:contains("Nature"), .ct-skills__item:contains("Animal Handling")' 
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Healing":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": '.ct-skills__item:contains("Medicine"), .ct-skills__item:contains("Herbalism Kit")' 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": '.ct-skills__item:contains("Medicine"), .ct-skills__item:contains("Herbalism Kit")' 
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Hospitality":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Persuasion"), .ct-skills__item:contains("Brewer's Supplies"), .ct-skills__item:contains("Cook's Utensils")` 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Persuasion"), .ct-skills__item:contains("Brewer's Supplies"), .ct-skills__item:contains("Cook's Utensils")`
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Making":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Arcana"), .ct-skills__item:contains("Artisan's Tools")` 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Arcana"), .ct-skills__item:contains("Artisan's Tools")`
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Passage":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Athletics"), .ct-skills__item:contains("Acrobatics")` 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Athletics"), .ct-skills__item:contains("Acrobatics")`
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Scribing":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("History"), .ct-skills__item:contains("Calligrapher's Supplies")` 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("History"), .ct-skills__item:contains("Calligrapher's Supplies")`
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Sentinel":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Insight"), .ct-skills__item:contains("Perception")` 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Insight"), .ct-skills__item:contains("Perception")`
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Shadow":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Stealth"), .ct-skills__item:contains("Performance")` 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Stealth"), .ct-skills__item:contains("Performance")`
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Storm":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Acrobatics"), .ct-skills__item:contains("Navigator's Tools")` 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Acrobatics"), .ct-skills__item:contains("Navigator's Tools")`
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Mark of Warding":{
    "multiOptions": {
      "d4": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Investigation"), .ct-skills__item:contains("Thieves' Tools")` 
        },
        "newRoll": '$1+1d4',
      },
      "d6": {
        "tohit": "0",
        "dmg": "0", 
        "save": "0",
        "check": "0",
        "replace": /(.)$/gi,//last character
        "replaceType": {
          "check": `.ct-skills__item:contains("Investigation"), .ct-skills__item:contains("Thieves' Tools")`
        },
        "newRoll": '$1+1d6',
      }
    },
    "type": "feat",
  },
  "Arcane Eloquence":{
      "tohit": "0",
      "dmg": "0",
      "save": "0",
      "check": "0",
      "replace": /(.)$/gi,//last character
      "replaceType": {
        "check": `.ct-skills__item:contains("Persuasion"), .ct-skills__item:contains("Intimidation"), .ct-skills__item:contains("Deception")` 
      },
      "newRoll": '$1+1d4',
        
      "type": "feat",
  },
  "Arcane Undertaker":{
      "tohit": "0",
      "dmg": "0",
      "save": "0",
      "check": "0",
      "replace": /(.)$/gi,//last character
      "replaceType": {
        "check": `.ct-skills__item:contains("History"), .ct-skills__item:contains("Medicine")` 
      },
      "newRoll": '$1+1d4',
        
      "type": "feat",
  },

  "Great Weapon Fighting": {
    "multiOptions": {
      "2024": { 
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /^(\d+d\d+)/gi,//find first roll
        "replaceType": {
          "dmg": 'button:has(.ddbc-damage--versatile), .ddbc-combat-item-attack--melee:has(.ddbc-note-components__component:contains("Two-Handed"))' //looks for versatile 2 hand button or two-handed trait in item note
        },
        "newRoll": '$1min3',//replace with original roll with minimum roll of 3
      },
      "Legacy": {
        "tohit": "0",
        "dmg": "0",
        "save": "0",
        "check": "0",
        "replace": /^(\d+d\d+)/gi,//find first roll
        "replaceType": {
            "dmg": 'button:has(.ddbc-damage--versatile), .ddbc-combat-item-attack--melee:has(.ddbc-note-components__component:contains("Two-Handed"))' //looks for versatile 2 hand button or two-handed trait in item note
        },
        "newRoll": '$1ro<3',//reroll 1 & 2
      },
    },
    "type": "feat",
  },  
}
var rollBuffFavorites = [];
var rollBuffContext = [];
var rollBuffPins = [];

function register_buff_row_context_menu() {
  $.contextMenu({
    selector: ".dropdown-check-list li",
    build: function(element, e) {

      let menuItems = {};

      let rowHtml = $(element);
      let rowBuff = rowHtml.find('[data-buff]').attr('data-buff');

      menuItems["favorite"] = {
        name: rollBuffFavorites.includes(rowBuff) ? "Remove From Favorites" : "Move to Favorites",
        callback: function(itemKey, opt, originalEvent) {
            if(rollBuffFavorites.includes(rowBuff)){
              rollBuffFavorites = rollBuffFavorites.filter(d=> d != rowBuff)
            }
            else{
              rollBuffFavorites.push(rowBuff)
            }
            localStorage.setItem('rollFavoriteBuffs' + window.PLAYER_ID, JSON.stringify(rollBuffFavorites));
            rebuild_all_buff_dropdowns();

        }
      };
      menuItems["pin"] = {
        name: rollBuffPins.includes(rowBuff) ? "Unpin" : "Pin",
        callback: function(itemKey, opt, originalEvent) {
            if(rollBuffPins.includes(rowBuff)){
              rollBuffPins = rollBuffPins.filter(d=> d != rowBuff)
            }
            else{
              rollBuffPins.push(rowBuff)
            }
            localStorage.setItem('rollBuffPins' + window.PLAYER_ID, JSON.stringify(rollBuffPins));
            rebuild_all_buff_dropdowns();

        }
      };
      /**** To do: Allow select menus to be added to roll context menus for this to work. Checkbox inputs can just be added as list items ****/
      /*
      menuItems["addToContext"] = {
        name: rollBuffContext.includes(rowBuff) ? "Remove from Roll Context Menu" : "Add to Roll Context Menu",
        callback: function(itemKey, opt, originalEvent) {
          if(rollBuffContext.includes(rowBuff)){
            rollBuffContext = rollBuffContext.filter(d=> d != rowBuff)
          }
          else{
            rollBuffContext.push(rowBuff)
          }
          rebuild_buffs();
        }
      };
      */
      return { items: menuItems };
    }

  })
}

window.avttBuffDropdowns = window.avttBuffDropdowns || [];

function rebuild_all_buff_dropdowns(){
  const openPopouts = Object.values(window.childWindows || {}).filter(popout => popout && !popout.closed);
  window.avttBuffDropdowns = window.avttBuffDropdowns.filter(entry => {
    const copies = new Set(openPopouts.flatMap(popout => [...popout.document.querySelectorAll(`[id="${entry.id}"]`)]));
    if(entry.element.closest("html").length > 0)
      copies.add(entry.element[0]);
    copies.forEach(element => build_buff_dropdown(entry.scope, false, $(element)));
    return copies.size > 0;
  });
}

const TOKEN_ROLL_SETTING_DEFAULTS = Object.freeze({
  critRange: '20',
  hitRoll: '',
  damageRoll: '',
  checkRoll: '',
  saveRoll: ''
});

function get_token_roll_settings(tokenId){
  return {
    ...TOKEN_ROLL_SETTING_DEFAULTS,
    ...(get_token_by_id(tokenId)?.options?.rollSettings || {})
  };
}

function save_token_roll_settings(tokenId, settings){
  const savedSettings = {...TOKEN_ROLL_SETTING_DEFAULTS, ...settings};
  const storedToken = window.all_token_objects?.[tokenId];
  if(storedToken) storedToken.options.rollSettings = savedSettings;
  const token = window.TOKEN_OBJECTS?.[tokenId];
  if(token){
    token.options.rollSettings = savedSettings;
    token.place_sync_persist();
  } else {
    storedToken?.sync?.();
  }
}

function get_note_roll_settings(noteId){
  return {
    ...TOKEN_ROLL_SETTING_DEFAULTS,
    ...(window.JOURNAL?.notes?.[noteId]?.rollSettings || {})
  };
}

function save_note_roll_settings(noteId, settings){
  const note = window.JOURNAL?.notes?.[noteId];
  if(!note) return;
  note.rollSettings = {...TOKEN_ROLL_SETTING_DEFAULTS, ...settings};
  debounceSendNote(noteId, note);
}


function build_roll_settings(settings, editable, saveSettings, scopeLabel){
  if(settings.crit == undefined) settings.crit = `${get_avtt_setting_value('monsterCritType') ?? '0'}`;
  const fields = [
    ['critRange', 'Crit Range', 'number', {min: 1, max: 20, step: 1}],
    ['crit', 'Crit Type', 'select', {options: [['0', 'Double damage dice'], ['1', 'Perfect Crits'], ['3', 'Double total damage'], ['2', 'Manual']]}],
    ['hitRoll', 'Add to Attacks', 'text'],
    ['damageRoll', 'Add to Damage', 'text'],
    ['checkRoll', 'Add to Checks', 'text'],
    ['saveRoll', 'Add to Saves', 'text']
  ];
  const panel = $(`<span class="avtt-token-roll-settings">
    <button type="button" class="avtt-token-roll-settings-toggle" title="${scopeLabel} Roll Settings" aria-label="${scopeLabel} Roll Settings"><span class="material-symbols-outlined">settings</span></button>
    <span class="avtt-token-roll-settings-fields">
      <span class="avtt-token-roll-settings-info">
        <span>• These settings apply to rolls made from this ${scopeLabel.toLowerCase()}'s statblock.</span>
        <span>• Perfect Crits is a normal roll + max roll on crit dice.</span>
        <span>• Double Damage Total is 2 × (damage dice + modifier).</span>
        <span>• Hold Shift/Ctrl for ADV/DIS; Alt + Shift/Ctrl for Super ADV/DIS.</span>
      </span>
    </span>
  </span>`);
  const fieldContainer = panel.find('.avtt-token-roll-settings-fields');
  fields.forEach(([key, label, type, options = {}]) => {
    const row = $('<label></label>').text(`${label}: `);
    let input;
    if(type === 'select'){
      input = $(`<select data-roll-setting="${key}"></select>`);
      options.options.forEach(([value, text]) => input.append($('<option></option>').val(value).text(text)));
    } else {
      input = $(`<input type="${type}" data-roll-setting="${key}">`);
      if(options.min != undefined) input.attr('min', options.min);
      if(options.max != undefined) input.attr('max', options.max);
      if(options.step != undefined) input.attr('step', options.step);
    }
    input.val(settings[key]).prop('disabled', !editable);
    input.on('change', function(){
      const updated = {...settings, [key]: $(this).val()};
      saveSettings(updated);
      Object.assign(settings, updated);
    });
    row.append(input);
    fieldContainer.find('.avtt-token-roll-settings-info').before(row);
  });
  panel.find('.avtt-token-roll-settings-toggle').on('click', function(event){
    event.preventDefault();
    event.stopPropagation();
    const ownerDocument = panel[0].ownerDocument;
    const willOpen = !panel.hasClass('visible');
    $(ownerDocument).find('.avtt-token-roll-settings.visible').not(panel).removeClass('visible');
    panel.toggleClass('visible', willOpen);
    $(ownerDocument).off('click.avttRollSettings').on('click.avttRollSettings', function(clickEvent){
      if($(clickEvent.target).closest('.avtt-token-roll-settings').length === 0)
        $(ownerDocument).find('.avtt-token-roll-settings.visible').removeClass('visible');
    });
  });
  panel.on('click', '.avtt-token-roll-settings-fields', event => event.stopPropagation());
  return panel;
}


function build_token_roll_settings(tokenId){
  const token = get_token_by_id(tokenId);
  if(!token) return undefined;
  return build_roll_settings(
    get_token_roll_settings(tokenId),
    window.DM === true || token.options.player_owned === true,
    settings => save_token_roll_settings(tokenId, settings),
    'Token'
  );
}

/** Compact, note-persisted roll settings for displayed PC templates. */
function build_note_roll_settings(noteId){
  if(!window.JOURNAL?.notes?.[noteId]) return undefined;
  return build_roll_settings(
    get_note_roll_settings(noteId),
    true,
    settings => save_note_roll_settings(noteId, settings),
    'Note'
  );
}

/** Token ids contain slashes, so they can't be used in an id attribute or selector as-is. */
function buff_dropdown_element_id(scope){
  if(scope?.type === 'token') return `avtt-buff-options-${`${scope.tokenId}`.replace(/[^a-z0-9_-]/gi, '_')}`;
  if(scope?.type === 'note') return `avtt-buff-options-note-${`${scope.noteId}`.replace(/[^a-z0-9_-]/gi, '_')}`;
  return 'avtt-buff-options';
}

/** Storage and condition plumbing, which differs between character, token, and note stat blocks. */
function buff_scope_accessor(scope){
  const elementId = buff_dropdown_element_id(scope);
  const listKey = listType => listType === 'favorite' ? 'rollbufffavorites' : 'rollbuffpins';
  if(scope?.type === 'token'){
    const tokenId = scope.tokenId;
    return {
      elementId,
      canEdit: function(){
        const token = get_token_by_id(tokenId);
        return token != undefined && (window.DM == true || token.options.player_owned == true);
      },
      read: function(){
        return [...(get_token_by_id(tokenId)?.options?.rollbuffs || [])];
      },
      write: function(buffs){
        const token = get_token_by_id(tokenId);
        if(token == undefined) return;
        token.options.rollbuffs = buffs;
        token.place_sync_persist();
      },
      getList: function(listType){
        return [...(get_token_by_id(tokenId)?.options?.[listKey(listType)] || [])];
      },
      setList: function(listType, list){
        const token = get_token_by_id(tokenId);
        if(token == undefined) return;
        token.options[listKey(listType)] = list;
        token.place_sync_persist();
      },
      setCondition: function(condition, value){
        const token = get_token_by_id(tokenId);
        if(token == undefined) return;
        token[(value !== false && value !== '0') ? 'addCondition' : 'removeCondition'](condition);
        token.place_sync_persist();
      }
    };
  }
  if(scope?.type === 'note'){
    const noteId = scope.noteId;
    const getNote = () => window.JOURNAL?.notes?.[noteId];
    const saveNote = () => {
      const note = getNote();
      if(note) debounceSendNote(noteId, note);
    };
    return {
      elementId,
      canEdit: function(){ return getNote() != undefined; },
      read: function(){ return [...(getNote()?.rollbuffs || [])]; },
      write: function(buffs){
        const note = getNote();
        if(!note) return;
        note.rollbuffs = buffs;
        saveNote();
      },
      getList: function(listType){ return [...(getNote()?.[listKey(listType)] || [])]; },
      setList: function(listType, list){
        const note = getNote();
        if(!note) return;
        note[listKey(listType)] = list;
        saveNote();
      },
      setCondition: function(){}
    };
  }
  const storageKey = listType => (listType === 'favorite' ? 'rollFavoriteBuffs' : 'rollBuffPins') + window.PLAYER_ID;
  return {
    elementId,
    canEdit: function(){ return true; },
    getList: function(listType){ return JSON.parse(localStorage.getItem(storageKey(listType))) || []; },
    setList: function(listType, list){ localStorage.setItem(storageKey(listType), JSON.stringify(list)); },
    read: function(){
      return JSON.parse(localStorage.getItem('rollBuffs' + window.PLAYER_ID)) || [];
    },
    write: function(buffs){
      window.rollBuffs = buffs;
      localStorage.setItem('rollBuffs' + window.PLAYER_ID, JSON.stringify(buffs));
    },
    setCondition: function(condition, value, context = {}){
      const turnOn = value !== false && value !== '0';
      const additionalCSS = context.menuOpen ? `.dropdown-check-list .avttBuffItems {
              display: block !important;
              position: absolute !important;
              background: var(--theme-background-solid) !important;
              color: var(--theme-contrast, #242528);
              z-index: 200 !important;
          }` : '';
      if(STANDARD_CONDITIONS.includes(condition)){
        click_condition(condition, value, context.menuOpen ? context.onDone : undefined, additionalCSS);
      } else if (is_abovevtt_page()) {
        const pc = find_pc_by_player_id(window.PLAYER_ID, false);
        if (!pc) return;
        const token = window.all_token_objects[pc.sheet];
        if (!token) return;
        token[turnOn ? 'addCondition' : 'removeCondition'](condition);
        token.place_sync_persist();
      } else {
        tabCommunicationChannel.postMessage({
          msgType: turnOn ? 'addCondition' : 'removeCondition',
          characterId: window.PLAYER_ID,
          text: condition,
          sendTo: window.sendToTab
        })
      }
    }
  };
}

function rebuild_buffs(fullBuild = false){
  return build_buff_dropdown({ type: 'character' }, fullBuild);
}

/** @param scope {{type: 'character'}|{type: 'token', tokenId: string}|{type: 'note', noteId: string}} whose buffs this dropdown edits */
function build_buff_dropdown(scope = { type: 'character' }, fullBuild = false, targetElement = undefined){
  const accessor = buff_scope_accessor(scope);
  const isCharacterScope = scope?.type === 'character' || scope == undefined;
  const elementId = accessor.elementId;
  const idPrefix = isCharacterScope ? '' : `${elementId}_`;
  const editable = accessor.canEdit();
  const registeredDropdown = window.avttBuffDropdowns.find(entry => entry.id === elementId);

  const buffDebuffKeys = Object.keys(buffsDebuffs);
  let selectedBuffs = accessor.read();
  const originalLength = selectedBuffs.length;
  selectedBuffs = selectedBuffs.filter(buff =>
    Array.isArray(buff) ? buffDebuffKeys.includes(buff[0]) : buffDebuffKeys.includes(buff)
  );
  if(selectedBuffs.length !== originalLength && editable){
    accessor.write(selectedBuffs);
    
  }
    
  if(isCharacterScope)
    window.rollBuffs = selectedBuffs;
  rollBuffFavorites = accessor.getList('favorite');
  rollBuffPins = accessor.getList('pin');
  
  let avttBuffSelect;
  const innerBuffHtml = `
    <ul id='${idPrefix}favoriteBuffs' data-group='favorite'><li>Favorite</li></ul>
    <ul data-group='class'><li>Class</li>
      <ul data-group='artificer'><li>Artificer</li></ul>
      <ul data-group='barbarian'><li>Barbarian</li></ul>
      <ul data-group='bard'><li>Bard</li></ul>
      <ul data-group='cleric'><li>Cleric</li></ul>
      <ul data-group='druid'><li>Druid</li></ul>
      <ul data-group='fighter'><li>Fighter</li></ul>
      <ul data-group='monk'><li>Monk</li></ul>
      <ul data-group='paladin'><li>Paladin</li></ul>
      <ul data-group='ranger'><li>Ranger</li></ul>
      <ul data-group='rogue'><li>Rogue</li></ul>
      <ul data-group='sorcerer'><li>Sorcerer</li></ul>
      <ul data-group='warlock'><li>Warlock</li></ul>
      <ul data-group='wizard'><li>Wizard</li></ul>
    </ul>
    <ul data-group='species'><li>Species</li>
      <ul data-group='halfling'><li>Halfling</li></ul>
    </ul>      
    <ul data-group='spell'><li>Spells</li></ul>
    <ul data-group='feat'><li>Feats</li></ul>
    <ul data-group='2024condition'><li>Conditions</li></ul>
  `
  if(fullBuild){
    avttBuffSelect = $(`<div id="${elementId}" class="dropdown-check-list${editable ? '' : ' readonly'}">
      <span class="clickHandle">Roll Buff/Debuffs</span>
      <ul class="avttBuffItems">
        ${innerBuffHtml}      
      </ul>
    </div>`)
  }
  else{
    // the registry keeps a handle on dropdowns living in popout documents, which $('#id') can't reach
    avttBuffSelect = targetElement ?? (registeredDropdown?.element?.closest('html').length > 0 ? registeredDropdown.element : $(`#${elementId}`));
    if(avttBuffSelect.length === 0) return undefined;
    avttBuffSelect.toggleClass('readonly', !editable);
    avttBuffSelect[0].querySelector('.avttBuffItems').innerHTML = innerBuffHtml;
  }
  const toggleBuffMenuVisiblity = function(){
    avttBuffSelect.toggleClass('visible')
    if(avttBuffSelect.hasClass('visible')){
      //set a timeout here to allow other automated clicks such as clicking the gamelog after setting a condition to finish before adding the close event
      setTimeout(function(){
        $(document).on('click.blurHandle', function(e){
          if($(e.target).closest(`#${elementId}, .context-menu-list`).length == 0){
            avttBuffSelect.toggleClass('visible', false)
            $(document).off('click.blurHandle');
          }
        })
      }, 250)
    }
  }

  const avttBuffItems = $(avttBuffSelect[0].querySelector('.avttBuffItems'));
  const findInItems = selector => $(avttBuffItems[0].querySelectorAll(selector));
  avttBuffSelect.off('click.clickHandle').on('click.clickHandle', '.clickHandle', function(){
    toggleBuffMenuVisiblity();
  })

  
 
  const toggleListEntry = function(listType, buffName){
    const list = accessor.getList(listType);
    accessor.setList(listType, list.includes(buffName) ? list.filter(d => d != buffName) : [...list, buffName]);
    rebuild_all_buff_dropdowns();
  }

  avttBuffSelect.off('click.headers').on('click.headers', 'ul>ul', function(e){
    e.stopPropagation();
    if($(e.target).is('li:first-of-type'))
      $(e.target).closest('ul').toggleClass('collapsed');
  })

  /** Persists a buff selection and mirrors any condition the buff carries. */
  const applyBuffChange = function(buffName, value, updatedBuffs){
    accessor.write(updatedBuffs);
    if(buffsDebuffs[buffName].condition == undefined) return;
    accessor.setCondition(buffsDebuffs[buffName].condition, value, {
      menuOpen: avttBuffSelect.hasClass('visible'),
      onDone: toggleBuffMenuVisiblity
    });
  }

  const sortedBuffs = Object.keys(buffsDebuffs).sort().reduce(
    (obj, key) => { 
      obj[key] = buffsDebuffs[key]; 
      return obj;
    }, 
    {}
  );
  const ownerDocument = avttBuffSelect[0].ownerDocument;
  const pinWrapper = $(`<div id='${idPrefix}avttBuffSheetPins' class='avttBuffSheetPins'></div>`);
  $(ownerDocument.querySelectorAll(`[id="${idPrefix}avttBuffSheetPins"]`)).remove()
 
  for(let i in sortedBuffs){
    const groupName = buffsDebuffs[i].type == 'class' ? buffsDebuffs[i].class : buffsDebuffs[i].type == 'species' ? buffsDebuffs[i].species : buffsDebuffs[i].type;
    const headerRow = findInItems(`ul[data-group='${groupName}']`);
    const replacedName = i.replace("'", '');
    const addToFavorite = rollBuffFavorites.includes(replacedName);
    const addToPins = rollBuffPins.includes(replacedName);
    const pinnedId = `${idPrefix}pin_buff_${replacedName}`;

    if(buffsDebuffs[i]['multiOptions'] != undefined){
      const row = $(`<li>
        <select id='${idPrefix}buff_${replacedName}' data-buff='${replacedName}'/>
          <option value='0'></option>
        </select>
        <label for='${idPrefix}buff_${replacedName}'>${i}</label>
        <div class='iconButtons'>
          <span title='Pin' class="material-symbols-outlined pinToSheet ${rollBuffPins.includes(replacedName) ? 'enabled' : ''}"> </span>
          <span title='Favorite' class="material-symbols-outlined favorite ${rollBuffFavorites.includes(replacedName) ? 'enabled' : ''}"> </span>
        </div>
      </li>`)
      const select = row.find('select');
      const currentSelected = selectedBuffs.find(d => d.includes(i));

      for(let j in buffsDebuffs[i]['multiOptions']){
        const option = $(`<option value='${j}'>${j}</option>`);
        select.append(option)
      }
      if(currentSelected != undefined){
        select.val(currentSelected[1])
      }
      select.prop('disabled', !editable);
      row.find('select').off('change.setRollBuff').on('change.setRollBuff', function(e){
        e.stopPropagation(); // the stat block window delegates input events for its own trackers
        const value = $(this).val();
        let updated = accessor.read().filter(d => !d.includes(i));
        if(value != '0'){
          updated.push([i, value])
        }
        $(this).blur();
        applyBuffChange(i, value, updated);
      })
      row.find('span.favorite').off('click.favorite').on('click.favorite', function(e){
        e.preventDefault();
        e.stopPropagation();
        toggleListEntry('favorite', replacedName);
      })
      row.find('span.pinToSheet').off('click.pinToSheet').on('click.pinToSheet', function(e){
        e.preventDefault();
        e.stopPropagation();
        toggleListEntry('pin', replacedName);
      })
      if(addToFavorite)
        findInItems(`ul[data-group='favorite']`).append(row);  
      else    
        headerRow.append(row);

      if(addToPins){
        const cloneRow = row.clone(true, true);
        const cloneSelect = cloneRow.find('select');
        cloneSelect.attr('id', pinnedId);
        cloneRow.find('label').attr('for', pinnedId);
        if(currentSelected != undefined){
          cloneSelect.val(currentSelected[1])
        }
        cloneSelect.off('change.syncRollBuff').on('change.syncRollBuff', function(e){
          row.find('select').val($(this).val())
        })
        select.off('change.syncRollBuff').on('change.syncRollBuff', function(e){
          cloneRow.find('select').val($(this).val());
        })
        pinWrapper.append(cloneRow);
      }
    } else{
      const row = $(`<li>
        <input type="checkbox" id='${idPrefix}buff_${replacedName}' data-buff='${replacedName}'/>
        <label for='${idPrefix}buff_${replacedName}'>${i}</label>
        <div class='iconButtons'>
          <span title='Pin' class="material-symbols-outlined pinToSheet ${rollBuffPins.includes(replacedName) ? 'enabled' : ''}"> </span>
          <span title='Favorite' class="material-symbols-outlined favorite ${rollBuffFavorites.includes(replacedName) ? 'enabled' : ''}"> </span>
        </div>
      </li>`)
      if(selectedBuffs.includes(i))
        row.find('input').prop('checked', true);
      row.find('input').prop('disabled', !editable);
      row.find('input').off('change.setRollBuff').on('change.setRollBuff', function(e){
        e.stopPropagation(); // the stat block window delegates input events for its own trackers
        const checked = $(this).is(':checked');
        let updated = accessor.read().filter(d => d != i);
        if(checked){
          updated.push(i)
        }
        $(this).blur();
        applyBuffChange(i, checked, updated);
      })
      row.find('span.favorite').off('click.favorite').on('click.favorite', function(e){
        e.preventDefault();
        e.stopPropagation();
        toggleListEntry('favorite', replacedName);
      })
      row.find('span.pinToSheet').off('click.pinToSheet').on('click.pinToSheet', function(e){
        e.preventDefault();
        e.stopPropagation();
        toggleListEntry('pin', replacedName);
      })
      if(addToFavorite)
        findInItems(`ul[data-group='favorite']`).append(row);
      else   
        headerRow.append(row);

      if(addToPins){
        const cloneRow = row.clone(true, true);
         cloneRow.find('input').attr('id', pinnedId);
         cloneRow.find('label').attr('for', pinnedId);
         cloneRow.find('input').off('change.syncRollBuff').on('change.syncRollBuff', function(e){
            row.find('input').prop('checked', $(this).is(':checked'));
         })
         row.find('input').off('change.syncRollBuff').on('change.syncRollBuff', function(e){
            cloneRow.find('input').prop('checked', $(this).is(':checked'));
         })
        pinWrapper.append(cloneRow);
      }
    }

  }
  findInItems(':scope ul > ul').each(function(){
    if(this.querySelectorAll('li').length < 2)
      $(this).hide();
  })

  if(fullBuild){
    if(isCharacterScope)
      $('.ct-primary-box__tab--actions .ct-actions h2, .ct-actions-mobile .ct-actions h2, .ct-actions-tablet .ct-tablet-box__header').after(avttBuffSelect)
    window.avttBuffDropdowns = window.avttBuffDropdowns.filter(entry => entry.id !== elementId);
    window.avttBuffDropdowns.push({ id: elementId, scope, element: avttBuffSelect });
  }

  const notePinContainer = targetElement && targetElement[0] !== registeredDropdown?.element?.[0]
    ? $(targetElement[0].closest('.resize_drag_window, body')?.querySelector('.avtt-note-roll-buff-pins') ?? [])
    : registeredDropdown?.pinContainer;
  if(isCharacterScope){
    const tabContent = $(ownerDocument.querySelectorAll(`[id="${elementId}"]~[class*='styles_tabFilter']>[class*='styles_content'], [id="${elementId}"]~.ct-tablet-box__content [class*='styles_tabFilter']>[class*='styles_content']`));
    tabContent.prepend(pinWrapper);
  } else if(scope?.type === 'note' && notePinContainer?.closest('html').length > 0) {
    notePinContainer.empty().append(pinWrapper);
  } else {
    avttBuffSelect.append(pinWrapper);
  }
  register_buff_row_context_menu();
  return avttBuffSelect;
}
