<script>
  import { LENGTH_PRESETS, TEMPLATES, MODES } from '../api.js';
  import Icon from '../ui/Icon.svelte';
  import Modal from '../ui/Modal.svelte';
  import Toggle from '../ui/Toggle.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Field from '../ui/Field.svelte';
  import ChipList from '../ui/ChipList.svelte';
  import StyleFields from '../ui/StyleFields.svelte';
  import NumberField from '../ui/NumberField.svelte';

  let { open = false, tab = null, config = $bindable(), onclose, ondone } = $props();

  const STEPS = [
    { id: 'quick', label: 'Quick', icon: 'sparkle' },
    { id: 'length', label: 'Length', icon: 'ruler' },
    { id: 'layout', label: 'Layout', icon: 'layout' },
    { id: 'words', label: 'Words', icon: 'tag' },
    { id: 'coauthor', label: 'Co-authors', icon: 'user' },
    { id: 'voice', label: 'Voice', icon: 'voice' },
  ];

  let step = $state(0);

  $effect(() => {
    if (!open) return;
    step = 0;
    if (tab?.id && config && config.tabs[tab.id] == null) config.tabs[tab.id] = {};
  });

  const active = $derived(tab);
  const tc = $derived(active && config?.tabs ? (config.tabs[active.id] ?? {}) : {});
  const d = $derived(active?.defaults ?? {});
  const hasConventional = $derived(active ? !['pr_comment', 'review', 'issue'].includes(active.id) : false);
  const isPr = $derived(active?.id === 'pr_create' || active?.id === 'pr_update');
  const presetsLen = $derived(active?.commit_message ? LENGTH_PRESETS.commit : LENGTH_PRESETS.markdown);
  const presetsTpl = $derived(active?.commit_message ? TEMPLATES.commit : TEMPLATES.markdown);
  const last = STEPS.length - 1;

  const rule = (field) => tc[field] ?? d[field] ?? { value: 0, mode: 'warn' };
  const set = (field, patch) => {
    if (!active) return;
    config.tabs[active.id][field] = { ...rule(field), ...patch };
  };

  function applyPreset(p) {
    if (!active) return;
    for (const [k, [value, mode]] of Object.entries(p.rules)) {
      config.tabs[active.id][k] = { value, mode };
    }
  }

  const activePreset = $derived(
    presetsLen.find((p) => Object.entries(p.rules).every(([k, [v]]) => (rule(k).value ?? 0) === v))?.id,
  );

  function finish() {
    const id = active?.id;
    ondone?.(id);
  }
</script>

<Modal
  open={open && !!active}
  title={active ? `Set up · ${active.label}` : 'Set up'}
  wide
  onclose={onclose}
>
  {#if active}
    <ol class="wizard-steps">
      {#each STEPS as s, i}
        <li>
          <button type="button" class:active={i === step} class:done={i < step} onclick={() => (step = i)}>
            <span class="ws-dot">{#if i < step}<Icon name="check" size={12} />{:else}{i + 1}{/if}</span>
            <span class="ws-label">{s.label}</span>
          </button>
        </li>
      {/each}
    </ol>

    <p class="muted small wz-lead">Defaults are already filled in. Change only what you need, then Continue.</p>

    {#if STEPS[step].id === 'quick'}
      <Field label="Length preset" info="Fine-tune numbers on the Length step.">
        <div class="preset-row">
          {#each presetsLen as p}
            <button type="button" class="preset-chip" class:on={activePreset === p.id} onclick={() => applyPreset(p)}>
              {p.label}<span class="note">{p.note}</span>
            </button>
          {/each}
        </div>
      </Field>
      {#if hasConventional}
        <Field label="Require feat: / fix: prefix">
          <Toggle
            checked={(tc.conventional ?? d.conventional)?.value === 'required'}
            onchange={(v) => (config.tabs[active.id].conventional = { value: v ? 'required' : 'off', mode: 'block' })}
          />
        </Field>
      {/if}
      {#if isPr}
        <Field label="Auto change table">
          <Toggle checked={tc.managed_table ?? false} onchange={(v) => (config.tabs[active.id].managed_table = v)} />
        </Field>
      {/if}
      <Field label="Enabled">
        <Toggle checked={tc.enabled !== false} onchange={(v) => (config.tabs[active.id].enabled = v)} label={tc.enabled !== false ? 'On' : 'Off'} />
      </Field>
    {:else if STEPS[step].id === 'length'}
      {#if active.has_title}
        <Field label="{active.commit_message ? 'Subject' : 'Title'} max">
          <div class="limit">
            <NumberField value={rule('subject_max').value || 72} step={2} min={1} unit="chars" onchange={(v) => set('subject_max', { value: v })} />
            <Segmented size="sm" options={MODES.filter((m) => m.id !== 'fix')} value={rule('subject_max').mode === 'fix' ? 'block' : rule('subject_max').mode} onchange={(m) => set('subject_max', { mode: m })} />
          </div>
        </Field>
      {/if}
      <Field label="Whole message max">
        <div class="limit">
          <NumberField value={rule('total_max').value || 500} step={50} min={0} unit="chars" onchange={(v) => set('total_max', { value: v })} />
          <Segmented size="sm" options={MODES} value={rule('total_max').mode} onchange={(m) => set('total_max', { mode: m })} />
        </div>
      </Field>
      {#if active.commit_message}
        <Field label="Wrap lines at">
          <div class="limit">
            <NumberField value={rule('wrap').value || 72} step={2} min={0} unit="cols" onchange={(v) => set('wrap', { value: v })} />
            <Segmented size="sm" options={MODES} value={rule('wrap').mode} onchange={(m) => set('wrap', { mode: m })} />
          </div>
        </Field>
      {/if}
    {:else if STEPS[step].id === 'layout'}
      {#if hasConventional}
        <Field label="Prefix like feat: / fix:">
          <Segmented
            size="sm"
            options={[{ id: 'off', label: 'Any' }, { id: 'required', label: 'Required' }, { id: 'forbidden', label: 'Never' }]}
            value={(tc.conventional ?? d.conventional)?.value ?? 'off'}
            onchange={(v) => (config.tabs[active.id].conventional = { ...(tc.conventional ?? d.conventional ?? { mode: 'warn' }), value: v })}
          />
        </Field>
      {/if}
      <Field label="Template" stacked>
        <div class="chips">
          {#each presetsTpl as p}
            <button type="button" class="chip pick" class:on={tc.template === p.text} onclick={() => (config.tabs[active.id].template = p.text)}>{p.name}</button>
          {/each}
          <button type="button" class="chip pick" class:on={!tc.template} onclick={() => { delete config.tabs[active.id].template; }}>Free form</button>
        </div>
      </Field>
      {#if isPr}
        <Field label="Change table">
          <Toggle checked={tc.managed_table ?? false} onchange={(v) => (config.tabs[active.id].managed_table = v)} />
        </Field>
      {/if}
    {:else if STEPS[step].id === 'words'}
      <Field label="Banned phrases" stacked>
        <ChipList
          items={(tc.banned_phrases ?? d.banned_phrases)?.value ?? []}
          empty="None"
          placeholder={'As an AI\nThis PR'}
          onchange={(v) => (config.tabs[active.id].banned_phrases = { value: v, mode: (tc.banned_phrases ?? d.banned_phrases)?.mode ?? 'warn' })}
        />
      </Field>
    {:else if STEPS[step].id === 'coauthor'}
      <Field label="Remove agent attribution">
        <Toggle checked={tc.strip_trailers ?? true} onchange={(v) => (config.tabs[active.id].strip_trailers = v)} />
      </Field>
    {:else}
      <Field label="Own style for this tab" info="Off uses the voice from Settings.">
        <Toggle
          checked={tc.style != null}
          onchange={(v) => {
            if (v) config.tabs[active.id].style = { ...config.global.style };
            else delete config.tabs[active.id].style;
          }}
        />
      </Field>
      {#if tc.style}
        <StyleFields bind:style={config.tabs[active.id].style} />
      {/if}
    {/if}

    {#snippet footer()}
      <button type="button" class="btn ghost sm" onclick={() => (step > 0 ? (step -= 1) : onclose?.())}>
        {step > 0 ? 'Back' : 'Cancel'}
      </button>
      {#if step < last}
        <button type="button" class="btn primary sm" onclick={() => (step += 1)}>
          Continue <span class="go"><Icon name="chevron-right" size={13} /></span>
        </button>
      {:else}
        <button type="button" class="btn primary sm" onclick={finish}>
          Save <span class="go"><Icon name="check" size={13} /></span>
        </button>
      {/if}
    {/snippet}
  {/if}
</Modal>

<style>
  .wz-lead { margin: 0 0 12px; }
</style>
