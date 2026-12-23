'use client'
import type { InboxM } from './useInbox'
import { boxKey, ownerKey } from '../lib/inbox'
import { iconBtn, navItem } from './inboxStyles'
import { Btn, C, exo, mono } from '@/shared/ui/kit'

export default function InboxFolders({ m }: { m: InboxM }) {
  const {
    boxes,
    scope,
    folder,
    setFolder,
    setOpen,
    newFolder,
    setNewFolder,
    editing,
    setEditing,
    confirmDel,
    setConfirmDel,
    dropOn,
    dragging,
    boxLabel,
    visibleFolders,
    createFolder,
    renameFolder,
    deleteFolder,
    dropProps,
    unread,
    defaultBox,
  } = m
  return (
    <>
      <nav aria-label="Folders" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {[
          { id: 'inbox', label: 'Inbox', drop: true },
          { id: 'sent', label: 'Sent', drop: false },
        ].map(f => (
          <button
            key={f.id}
            onClick={() => {
              setFolder(f.id)
              setOpen(null)
            }}
            {...(f.drop ? dropProps(null) : {})}
            style={navItem(folder === f.id, f.drop && dropOn === 'inbox')}
          >
            <span style={{ flex: 1 }}>{f.label}</span>
            {f.id === 'inbox' && folder === 'inbox' && unread > 0 && (
              <span style={{ fontFamily: mono, fontSize: 12, color: C.blue }}>{unread}</span>
            )}
          </button>
        ))}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            margin: '14px 4px 4px',
          }}
        >
          <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>Folders</span>
          <button
            title="New folder"
            onClick={() => setNewFolder({ name: '', box: defaultBox ? boxKey(defaultBox) : '' })}
            style={{
              background: 'none',
              border: 'none',
              color: C.blue,
              cursor: 'pointer',
              fontFamily: exo,
              fontSize: 13,
            }}
          >
            + New
          </button>
        </div>
        {newFolder && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: 6,
              border: `1px solid ${C.border}`,
              borderRadius: 6,
            }}
          >
            <input
              autoFocus
              value={newFolder.name}
              maxLength={60}
              placeholder="Folder name"
              onChange={e => setNewFolder({ ...newFolder, name: e.target.value })}
              onKeyDown={e => {
                if (e.key === 'Enter') createFolder()
                if (e.key === 'Escape') setNewFolder(null)
              }}
              style={{
                background: 'transparent',
                border: `1px solid ${C.border}`,
                borderRadius: 4,
                padding: '5px 8px',
                color: C.text,
                fontFamily: exo,
                fontSize: 14,
              }}
            />
            {boxes.length > 1 && (
              <select
                value={newFolder.box}
                onChange={e => setNewFolder({ ...newFolder, box: e.target.value })}
                style={{
                  background: C.bg,
                  border: `1px solid ${C.border}`,
                  borderRadius: 4,
                  padding: '4px 6px',
                  color: C.text,
                  fontFamily: exo,
                  fontSize: 13,
                }}
              >
                {boxes.map(b => (
                  <option key={boxKey(b)} value={boxKey(b)}>
                    In {boxLabel(boxKey(b))}
                  </option>
                ))}
              </select>
            )}
            <div style={{ display: 'flex', gap: 6 }}>
              <Btn small onClick={createFolder} disabled={!newFolder.name.trim()}>
                Create
              </Btn>
              <Btn small variant="ghost" onClick={() => setNewFolder(null)}>
                Cancel
              </Btn>
            </div>
          </div>
        )}
        {!visibleFolders.length && !newFolder && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, padding: '2px 8px', lineHeight: 1.45 }}>
            Create a folder, then drag emails onto it.
          </div>
        )}
        {visibleFolders.map(f =>
          editing?.id === f.id ? (
            <input
              key={f.id}
              autoFocus
              value={editing.name}
              maxLength={60}
              onChange={e => setEditing({ ...editing, name: e.target.value })}
              onBlur={renameFolder}
              onKeyDown={e => {
                if (e.key === 'Enter') renameFolder()
                if (e.key === 'Escape') setEditing(null)
              }}
              style={{
                background: 'transparent',
                border: `1px solid ${C.blue}`,
                borderRadius: 6,
                padding: '6px 8px',
                color: C.text,
                fontFamily: exo,
                fontSize: 14,
              }}
            />
          ) : confirmDel === f.id ? (
            <div
              key={f.id}
              style={{
                padding: '6px 8px',
                border: `1px solid ${C.red}`,
                borderRadius: 6,
                fontFamily: exo,
                fontSize: 13,
                color: C.sec,
              }}
            >
              Delete “{f.name}”? Its emails go back to the Inbox.
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <Btn small color={C.red} onClick={() => deleteFolder(f.id)}>
                  Delete
                </Btn>
                <Btn small variant="ghost" onClick={() => setConfirmDel(null)}>
                  Keep
                </Btn>
              </div>
            </div>
          ) : (
            <div key={f.id} className="byk-folder" style={{ position: 'relative' }}>
              <button
                onClick={() => {
                  setFolder(f.id)
                  setOpen(null)
                }}
                onDoubleClick={() => setEditing({ id: f.id, name: f.name })}
                {...dropProps(f.id)}
                title={scope === 'all' && boxes.length > 1 ? `${f.name} · ${boxLabel(ownerKey(f))}` : f.name}
                style={{
                  ...navItem(folder === f.id, dropOn === f.id),
                  opacity: dragging && dragging !== ownerKey(f) ? 0.4 : 1,
                }}
              >
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  📁 {f.name}
                </span>
              </button>
              <span
                className="byk-folder-actions"
                style={{ position: 'absolute', right: 4, top: 5, display: 'flex', gap: 2 }}
              >
                <button title="Rename" onClick={() => setEditing({ id: f.id, name: f.name })} style={iconBtn}>
                  ✎
                </button>
                <button title="Delete folder" onClick={() => setConfirmDel(f.id)} style={iconBtn}>
                  ✕
                </button>
              </span>
            </div>
          ),
        )}
      </nav>
    </>
  )
}
