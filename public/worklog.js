import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'

const SUPABASE_URL = 'https://movexxnyiruogvmlwrnm.supabase.co'
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_kEmxsuXD2UwTThCc1Cufag_zuuTJcHI'
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)

const $ = id => document.getElementById(id)
let entries = []
let mode = 'all'
let reordering = false
let draggedId = null
const dialog = $('worklogDialog')

async function init() {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    location.href = './index.html'
    return
  }

  $('userEmail').textContent = session.user.email || ''
  $('worklogView').classList.remove('hidden')
  await loadEntries()
}

async function loadEntries() {
  const { data, error } = await supabase
    .from('worklog_entries')
    .select('*')
    .order('week_start', { ascending: false })
    .order('source_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })

  if (error) {
    console.error(error)
    alert('업무일지를 불러오지 못했습니다.')
    return
  }

  entries = data || []
  render()
}

function visibleEntries() {
  const q = $('worklogSearch').value.trim().toLowerCase()
  return entries.filter(e => {
    const modeOk = mode === 'all' || (mode === 'pending' ? !e.completed : e.completed)
    const qOk = !q || String(e.content || '').toLowerCase().includes(q)
    return modeOk && qOk
  })
}

function orderedWeek(items) {
  return [...items].sort((a, b) => (a.display_order ?? Number.MAX_SAFE_INTEGER) - (b.display_order ?? Number.MAX_SAFE_INTEGER))
}

function sameStatus(a, b) {
  return !!a.completed === !!b.completed
}

function sameWeek(a, b) {
  return !a.pinned && !b.pinned && a.week_start === b.week_start && a.week_end === b.week_end
}

function canReorder() {
  return !reordering && !$('worklogSearch').value.trim()
}

function render() {
  const visible = visibleEntries()
  const ongoing = visible.filter(e => e.pinned)
  const normal = visible.filter(e => !e.pinned)

  $('ongoingWrap').classList.toggle('hidden', ongoing.length === 0)
  $('ongoingCount').textContent = ongoing.length ? ongoing.length + '건' : ''
  $('ongoingRows').innerHTML = ongoing.map(e => taskRow(e)).join('')

  const groups = new Map()
  normal.forEach(e => {
    const key = e.week_start + '|' + e.week_end
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(e)
  })

  $('weekGroups').innerHTML = [...groups.entries()].map(([key, items]) => {
    const [start, end] = key.split('|')
    // Keep the original order within each status, with unfinished tasks first.
    const ordered = orderedWeek(items)
    const pending = ordered.filter(e => !e.completed)
    const completed = ordered.filter(e => e.completed)
    const sortedItems = [...pending, ...completed]
    return '<section class="week-section">' +
      '<div class="week-head"><h2>' + weekLabel(start, end) + '</h2><div class="week-actions"><button type="button" class="week-add" data-week="' + esc(key) + '"' + (reordering ? ' disabled' : '') + '>+ 업무 추가</button><label class="check" style="font-size:12px"><input class="week-select-all" type="checkbox" data-week="' + esc(key) + '"' + (items.length && items.every(x => x.completed) ? ' checked' : '') + ' /> 전체선택</label><span class="week-count">' + items.length + '건</span></div></div>' +
      '<div class="task-list">' + sortedItems.map(e => {
        const peers = e.completed ? completed : pending
        const position = peers.indexOf(e)
        return taskRow(e, { up: position > 0, down: position < peers.length - 1 })
      }).join('') + '</div>' +
    '</section>'
  }).join('')

  document.querySelectorAll('.task-check').forEach(input => {
    input.disabled = reordering
    input.addEventListener('click', e => e.stopPropagation())
    input.addEventListener('change', () => toggleComplete(input.dataset.id, input.checked))
  })
  document.querySelectorAll('.task-content').forEach(el => {
    el.addEventListener('click', () => openTask(el.dataset.id))
  })
  document.querySelectorAll('.week-select-all').forEach(input => {
    const [start, end] = input.dataset.week.split('|')
    const weekItems = normal.filter(e => e.week_start === start && e.week_end === end)
    const doneCount = weekItems.filter(e => e.completed).length
    input.disabled = reordering
    input.indeterminate = doneCount > 0 && doneCount < weekItems.length
    input.addEventListener('change', () => toggleWeek(start, end, input.checked))
  })

  document.querySelectorAll('.week-add').forEach(btn => {
    btn.addEventListener('click', () => {
      const [start, end] = btn.dataset.week.split('|')
      openNew(start, end)
    })
  })
  $('newTaskBtn').disabled = reordering
  bindReorderControls()
  $('worklogEmpty').classList.toggle('hidden', visible.length > 0)
}

function taskRow(e, moves = null) {
  const enabled = moves && canReorder()
  const title = $('worklogSearch').value.trim() ? '검색을 해제하면 순서를 변경할 수 있습니다' : '같은 주차·완료 상태 안에서 순서를 변경합니다'
  const draggable = Boolean(enabled && (moves.up || moves.down))
  const controls = moves ? '<div class="task-controls" title="' + esc(title) + '">' +
    '<span class="drag-handle" draggable="' + draggable + '" role="button" aria-label="업무 순서 이동 (방향키 또는 드래그)" aria-disabled="' + !draggable + '" tabindex="' + (draggable ? '0' : '-1') + '">⠿</span>' +
    '</div>' : ''
  return '<div class="task-row ' + (e.completed ? 'completed' : '') + '" data-task-id="' + esc(e.id) + '">' +
    '<input class="task-check" type="checkbox" data-id="' + esc(e.id) + '"' + (e.completed ? ' checked' : '') + ' />' +
    '<div class="task-content" data-id="' + esc(e.id) + '">' + esc(e.content) + '</div>' +
    '<div class="task-meta">' + (e.pinned ? '<span class="pin-badge">계속 확인</span>' : controls) + '</div>' +
  '</div>'
}

function weekFor(entry) {
  return orderedWeek(entries.filter(e => sameWeek(e, entry)))
}

function reorderedWeek(week, sourceId, targetId, after) {
  const source = week.find(e => e.id === sourceId)
  const target = week.find(e => e.id === targetId)
  if (!source || !target || source === target || !sameStatus(source, target)) return null
  const peers = week.filter(e => sameStatus(e, source))
  const moved = peers.filter(e => e !== source)
  moved.splice(moved.indexOf(target) + (after ? 1 : 0), 0, source)
  let i = 0
  const next = week.map(e => sameStatus(e, source) ? moved[i++] : e)
  return next.every((e, index) => e === week[index]) ? null : next
}

async function moveTask(sourceId, targetId, after, restoreFocus = false) {
  if (!canReorder()) return
  const source = entries.find(e => e.id === sourceId)
  const target = entries.find(e => e.id === targetId)
  if (!source || !target || !sameWeek(source, target)) return
  const next = reorderedWeek(weekFor(source), sourceId, targetId, after)
  if (!next) return

  reordering = true
  render()
  try {
    const { error } = await supabase.rpc('reorder_worklog_week', {
      p_week_start: source.week_start,
      p_week_end: source.week_end,
      p_ids: next.map(e => e.id)
    })
    if (error) throw error
    next.forEach((e, index) => { e.display_order = index + 1 })
  } catch (error) {
    console.error(error)
    alert('업무 순서 저장에 실패했습니다. 다시 시도해 주세요.')
  } finally {
    reordering = false
    render()
    if (restoreFocus) {
      const row = [...document.querySelectorAll('.task-row')].find(el => el.dataset.taskId === sourceId)
      const handle = row?.querySelector('.drag-handle')
      if (handle?.draggable) handle.focus()
    }
  }
}

function clearDrag() {
  draggedId = null
  document.querySelectorAll('.task-row.dragging, .task-row.drop-before, .task-row.drop-after').forEach(el => {
    el.classList.remove('dragging', 'drop-before', 'drop-after')
  })
}

function bindReorderControls() {
  document.querySelectorAll('#weekGroups .task-row').forEach(row => {
    const id = row.dataset.taskId
    const handle = row.querySelector('.drag-handle')
    if (!handle) return
    handle.addEventListener('keydown', event => {
      if (!handle.draggable || !canReorder() || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
      event.preventDefault()
      const task = entries.find(e => e.id === id)
      if (!task) return
      const peers = weekFor(task).filter(e => sameStatus(e, task))
      const down = event.key === 'ArrowDown'
      const adjacent = peers[peers.indexOf(task) + (down ? 1 : -1)]
      if (adjacent) moveTask(id, adjacent.id, down, true)
    })
    // Native drag-and-drop is not available on all touch devices.
    let touchPointer = null
    handle.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch' || !handle.draggable || !canReorder()) return
      event.preventDefault()
      touchPointer = event.pointerId
      handle.setPointerCapture(touchPointer)
      draggedId = id
      row.classList.add('dragging')
    })
    function touchTarget(event) {
      const targetRow = document.elementFromPoint(event.clientX, event.clientY)?.closest('#weekGroups .task-row')
      const target = entries.find(e => e.id === targetRow?.dataset.taskId)
      const source = entries.find(e => e.id === id)
      if (!targetRow || !source || !target || source === target || !sameWeek(source, target) || !sameStatus(source, target) || !canReorder()) return null
      const rect = targetRow.getBoundingClientRect()
      return { row: targetRow, id: target.id, after: event.clientY >= rect.top + rect.height / 2 }
    }
    handle.addEventListener('pointermove', event => {
      if (touchPointer !== event.pointerId) return
      const target = touchTarget(event)
      document.querySelectorAll('.drop-before, .drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'))
      if (target) target.row.classList.add(target.after ? 'drop-after' : 'drop-before')
    })
    handle.addEventListener('pointerup', event => {
      if (touchPointer !== event.pointerId) return
      const target = touchTarget(event)
      touchPointer = null
      clearDrag()
      if (target) moveTask(id, target.id, target.after)
    })
    function cancelTouch(event) {
      if (touchPointer !== event.pointerId) return
      touchPointer = null
      clearDrag()
    }
    handle.addEventListener('pointercancel', cancelTouch)
    handle.addEventListener('lostpointercapture', cancelTouch)
    handle.addEventListener('dragstart', event => {
      if (!canReorder() || !handle.draggable) { event.preventDefault(); return }
      draggedId = id
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', id)
      row.classList.add('dragging')
    })
    handle.addEventListener('dragend', clearDrag)
    function validTarget() {
      if (!draggedId || draggedId === id || !canReorder()) return false
      const source = entries.find(e => e.id === draggedId)
      const target = entries.find(e => e.id === id)
      return source && target && sameWeek(source, target) && sameStatus(source, target)
    }
    function isAfter(event) {
      const rect = row.getBoundingClientRect()
      return event.clientY >= rect.top + rect.height / 2
    }
    row.addEventListener('dragover', event => {
      if (!validTarget()) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      document.querySelectorAll('.drop-before, .drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'))
      row.classList.add(isAfter(event) ? 'drop-after' : 'drop-before')
    })
    row.addEventListener('dragleave', event => {
      if (!row.contains(event.relatedTarget)) row.classList.remove('drop-before', 'drop-after')
    })
    row.addEventListener('drop', event => {
      if (!validTarget()) return
      event.preventDefault()
      const sourceId = draggedId
      const after = isAfter(event)
      clearDrag()
      moveTask(sourceId, id, after)
    })
  })
}

async function toggleWeek(start, end, completed) {
  const targets = visibleEntries().filter(e => !e.pinned && e.week_start === start && e.week_end === end)
  if (!targets.length) return

  const ids = targets.map(e => e.id)
  const { error } = await supabase
    .from('worklog_entries')
    .update({
      completed,
      completed_at: completed ? new Date().toISOString() : null,
      updated_at: new Date().toISOString()
    })
    .in('id', ids)

  if (error) {
    alert('주간 전체선택 저장에 실패했습니다.')
    await loadEntries()
    return
  }

  entries.forEach(item => {
    if (ids.includes(item.id)) {
      item.completed = completed
      item.completed_at = completed ? new Date().toISOString() : null
    }
  })
  render()
}

async function toggleComplete(id, completed) {
  const { error } = await supabase
    .from('worklog_entries')
    .update({
      completed,
      completed_at: completed ? new Date().toISOString() : null,
      updated_at: new Date().toISOString()
    })
    .eq('id', id)

  if (error) {
    alert('완료 상태 저장에 실패했습니다.')
    await loadEntries()
    return
  }

  const target = entries.find(e => e.id === id)
  if (target) {
    target.completed = completed
    target.completed_at = completed ? new Date().toISOString() : null
  }
  render()
}

function localDate(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return y + '-' + m + '-' + day
}

function weekDates(value = new Date(), offset = 0) {
  // Parse calendar dates locally to avoid a UTC date shift.
  const monday = typeof value === 'string' ? new Date(value + 'T12:00:00') : new Date(value)
  if (Number.isNaN(monday.getTime())) return null
  const day = monday.getDay()
  monday.setDate(monday.getDate() - ((day + 6) % 7) + offset * 7)
  const friday = new Date(monday)
  friday.setDate(monday.getDate() + 4)
  return { start: localDate(monday), end: localDate(friday) }
}

function setWeek(start, end) {
  $('wWeekStart').value = start
  $('wWeekEnd').value = end
}

function setRelativeWeek(offset) {
  const dates = weekDates(new Date(), offset)
  if (dates) setWeek(dates.start, dates.end)
}

function openNew(start, end) {
  if (reordering) return
  $('worklogForm').reset()
  $('wId').value = ''
  $('worklogDialogTitle').textContent = '업무 추가'
  $('deleteWorklogBtn').classList.add('hidden')
  $('worklogMsg').textContent = ''

  if (start && end) setWeek(start, end)
  else setRelativeWeek(0)

  dialog.showModal()
  $('wContent').focus()
}

function openTask(id) {
  if (reordering) return
  const e = entries.find(x => x.id === id)
  if (!e) return

  $('worklogForm').reset()
  $('wId').value = e.id
  $('wWeekStart').value = e.week_start || ''
  $('wWeekEnd').value = e.week_end || ''
  $('wContent').value = e.content || ''
  $('wPinned').checked = !!e.pinned
  $('wCompleted').checked = !!e.completed
  $('worklogDialogTitle').textContent = '업무 수정'
  $('deleteWorklogBtn').classList.remove('hidden')
  $('worklogMsg').textContent = ''
  dialog.showModal()
}

$('worklogForm').addEventListener('submit', async e => {
  e.preventDefault()

  const id = $('wId').value
  const payload = {
    week_start: $('wWeekStart').value,
    week_end: $('wWeekEnd').value,
    content: $('wContent').value.trim(),
    pinned: $('wPinned').checked,
    completed: $('wCompleted').checked,
    completed_at: $('wCompleted').checked ? new Date().toISOString() : null,
    updated_at: new Date().toISOString()
  }

  if (!payload.content) return
  $('worklogMsg').textContent = '저장 중...'

  let result
  if (id) {
    const prior = entries.find(e => e.id === id)
    if (prior && (prior.week_start !== payload.week_start || prior.week_end !== payload.week_end || prior.pinned !== payload.pinned)) {
      payload.display_order = null
    }
    result = await supabase.from('worklog_entries').update(payload).eq('id', id)
  } else {
    result = await supabase.from('worklog_entries').insert(payload)
  }

  if (result.error) {
    $('worklogMsg').textContent = result.error.message
    return
  }

  dialog.close()
  await loadEntries()
})

$('deleteWorklogBtn').addEventListener('click', async () => {
  const id = $('wId').value
  if (!id) return
  if (!confirm('이 업무를 삭제할까요?')) return

  const { error } = await supabase.from('worklog_entries').delete().eq('id', id)
  if (error) {
    $('worklogMsg').textContent = error.message
    return
  }

  dialog.close()
  await loadEntries()
})

document.querySelectorAll('.view-switch button').forEach(btn => {
  btn.addEventListener('click', () => {
    mode = btn.dataset.mode
    document.querySelectorAll('.view-switch button').forEach(x => x.classList.toggle('active', x === btn))
    render()
  })
})

$('worklogSearch').addEventListener('input', render)


$('newTaskBtn').addEventListener('click', () => openNew())
$('wThisWeekBtn')?.addEventListener('click', () => setRelativeWeek(0))
$('wNextWeekBtn')?.addEventListener('click', () => setRelativeWeek(1))
$('wWeekStart').addEventListener('change', () => {
  const value = $('wWeekStart').value
  if (!value) return
  const dates = weekDates(value)
  if (dates) setWeek(dates.start, dates.end)
})
$('closeWorklogDialog').addEventListener('click', () => dialog.close())
$('cancelWorklogBtn').addEventListener('click', () => dialog.close())
$('logoutBtn').addEventListener('click', async () => {
  await supabase.auth.signOut()
  location.href = './index.html'
})

function weekLabel(start, end) {
  return shortDate(start) + ' ~ ' + shortDate(end)
}
function shortDate(v) {
  if (!v) return ''
  const [y,m,d] = String(v).split('-')
  return y.slice(2) + '.' + m + '.' + d + '.'
}
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, s => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[s]))
}

init()
