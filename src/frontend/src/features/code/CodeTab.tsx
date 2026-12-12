// [CodeFlow · frontend Studio]
// Tab Xem code: xem trước từng file sẽ sinh ra trước khi tải zip.

import { useEffect, useState } from 'react'
import { getApiError, type ApiErrorBody } from '../../shared/api'
import { Alert } from '../../shared/ui/Alert'
import { codeApi, type CodeFile } from './api'
import './CodeTab.css'

interface CodeTabProps {
  projectId: string
  /** Có thay đổi chưa lưu: server chỉ sinh code từ bản đã lưu */
  dirty: boolean
}

/** Xem các file sẽ có trong zip (chỉ đọc), dùng giá trị điền sẵn thay cho secret và tài khoản admin */
export function CodeTab({ projectId, dirty }: CodeTabProps) {
  const [files, setFiles] = useState<CodeFile[] | null>(null)
  const [error, setError] = useState<ApiErrorBody | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    codeApi
      .files(projectId)
      .then((list) => {
        setFiles(list)
        setSelected((cur) => cur ?? list.find((f) => f.path === 'README.md')?.path ?? list[0]?.path ?? null)
      })
      .catch((err) => setError(getApiError(err)))
  }, [projectId])

  const file = files?.find((f) => f.path === selected)

  return (
    <div className="code-tab">
      {dirty && <Alert tone="info">Có thay đổi chưa lưu. Đây là code của bản đã lưu gần nhất.</Alert>}
      {error && (
        <Alert>
          {error.message}
          {error.details?.map((d) => (
            <div key={`${d.path}:${d.message}`}>
              {d.path}: {d.message}
            </div>
          ))}
        </Alert>
      )}
      {!files && !error && <p>Đang sinh code...</p>}
      {files && (
        <div className="code-tab__body">
          <ul className="code-tab__files" aria-label="Danh sách file">
            {files.map((f) => (
              <li key={f.path}>
                <button type="button" className={f.path === selected ? 'active' : undefined} onClick={() => setSelected(f.path)}>
                  {f.path}
                </button>
              </li>
            ))}
          </ul>
          <div className="code-tab__viewer">
            {file && (
              <>
                <h3>{file.path}</h3>
                <pre>
                  <code>{file.content}</code>
                </pre>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
