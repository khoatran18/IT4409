import { useState, type FormEvent } from 'react'
import { ShieldCheck, Rocket } from 'lucide-react'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Input } from '../../shared/ui/Input'
import { saveBlob } from '../../shared/download'
import type { ApiErrorBody } from '../../shared/api'
import { generateApi, readApiError, type Issue, type ValidationReport } from './api'
import { validateAccount } from './account'
import './GenerateTab.css'

function IssueList({ title, issues }: { title: string; issues: Issue[] }) {
  if (issues.length === 0) return null
  return (
    <>
      <h3>
        {title} ({issues.length})
      </h3>
      <ul className="generate-issues">
        {issues.map((issue) => (
          <li key={`${issue.path}:${issue.message}`}>
            <code>{issue.path}</code> {issue.message}
          </li>
        ))}
      </ul>
    </>
  )
}

interface GenerateTabProps {
  projectId: string
  /** Có thay đổi chưa lưu: server chỉ sinh code từ bản đã lưu */
  dirty: boolean
}

export function GenerateTab({ projectId, dirty }: GenerateTabProps) {
  const [report, setReport] = useState<ValidationReport | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [failure, setFailure] = useState<ApiErrorBody | null>(null)
  const [downloaded, setDownloaded] = useState<string | null>(null)

  const fieldErrors = validateAccount(email, password)

  async function handleCheck() {
    setChecking(true)
    setCheckError(null)
    try {
      setReport(await generateApi.validate(projectId))
    } catch (err) {
      setReport(null)
      setCheckError((await readApiError(err)).message)
    } finally {
      setChecking(false)
    }
  }

  async function handleGenerate(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    setDownloaded(null)
    if (fieldErrors.email || fieldErrors.password) return
    setGenerating(true)
    setFailure(null)
    try {
      const { blob, filename } = await generateApi.generate(projectId, { adminEmail: email.trim(), adminPassword: password })
      saveBlob(blob, filename)
      setDownloaded(filename)
      setPassword('')
      setSubmitted(false)
    } catch (err) {
      setFailure(await readApiError(err))
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="generate-tab">
      {dirty && <Alert tone="info">Có thay đổi chưa lưu. Hãy lưu dự án trước khi kiểm tra hoặc Generate.</Alert>}

      <section>
        <h2>Kiểm tra</h2>
        <Button variant="secondary" onClick={handleCheck} disabled={checking || dirty} icon={ShieldCheck}>
          {checking ? 'Đang kiểm tra...' : 'Kiểm tra schema'}
        </Button>
        {checkError && <Alert>{checkError}</Alert>}
        {report?.valid && <Alert tone="info">Schema hợp lệ.</Alert>}
        {report && <IssueList title="Lỗi" issues={report.errors} />}
        {report && <IssueList title="Cảnh báo" issues={report.warnings} />}
      </section>

      <section>
        <h2>Generate</h2>
        <p>
          Đây là tài khoản <strong>admin của ứng dụng được sinh ra</strong> (không phải tài khoản Studio của bạn). Ứng dụng dùng nó để tạo admin đầu tiên khi chạy lần đầu. Thông tin chỉ được ghi vào file .env.example trong zip, Studio không lưu lại.
        </p>
        <form onSubmit={handleGenerate} noValidate className="generate-form">
          <Input
            label="Email admin"
            name="adminEmail"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {submitted && fieldErrors.email && <div className="generate-error">{fieldErrors.email}</div>}
          <Input
            label="Mật khẩu admin"
            name="adminPassword"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {submitted && fieldErrors.password && <div className="generate-error">{fieldErrors.password}</div>}
          <label className="generate-check">
            <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
            Hiện mật khẩu
          </label>
          <Button type="submit" icon={Rocket} disabled={generating || dirty}>
            {generating ? 'Đang sinh code...' : 'Generate và tải zip'}
          </Button>
        </form>

        {failure && (
          <Alert>
            {failure.message}
            {failure.details && <IssueList title="Chi tiết" issues={failure.details} />}
          </Alert>
        )}
        {downloaded && <Alert tone="info">Đã tải {downloaded}. Giải nén rồi chạy start.sh hoặc start.bat.</Alert>}
      </section>
    </div>
  )
}
