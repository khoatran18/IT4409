import { useMemo, useState, type FormEvent } from 'react'
import { ShieldCheck, Rocket } from 'lucide-react'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Input } from '../../shared/ui/Input'
import { saveBlob } from '../../shared/download'
import { fieldApiError, userMessage, type ApiErrorBody } from '../../shared/api'
import { clearFieldApiError } from '../../shared/api/errors'
import { useSchemaStore } from '../../core/schema-store'
import { issueLocation, validateStudioProject } from '../projects/validation'
import { generateApi, readApiError, type Issue, type ValidationReport } from './api'
import { validateAccount } from './account'
import './GenerateTab.css'

function IssueList({ title, issues }: { title: string; issues: Issue[] }) {
  const project = useSchemaStore((s) => s.project)
  if (issues.length === 0) return null
  return (
    <>
      <h3>
        {title} ({issues.length})
      </h3>
      <ul className="generate-issues">
        {issues.map((issue) => (
          <li key={`${issue.path}:${issue.message}`}>
            <strong>{issueLocation(project, issue.path)}</strong> · {userMessage(issue.message)}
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
  const [checked, setChecked] = useState<{ project: string; report: ValidationReport }>()
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [touched, setTouched] = useState({ email: false, password: false })
  const [generating, setGenerating] = useState(false)
  const [failure, setFailure] = useState<ApiErrorBody | null>(null)
  const [downloaded, setDownloaded] = useState<string | null>(null)

  const project = useSchemaStore((s) => s.project)
  const projectJson = useMemo(() => JSON.stringify(project), [project])
  const report = checked?.project === projectJson && !dirty ? checked.report : undefined
  const localIssues = useMemo(() => validateStudioProject(project, true), [project])
  const fieldErrors = validateAccount(email, password)
  const emailIssue = fieldApiError(failure, 'adminEmail')
  const passwordIssue = fieldApiError(failure, 'adminPassword')
  const failedIssues = failure?.details?.filter((issue) => !['adminEmail', 'adminPassword'].includes(issue.path)) ?? []
  const disabled = Boolean(generating || dirty || report?.valid === false || (failure?.code === 'VALIDATION_ERROR' && failedIssues.length) || localIssues.length || fieldErrors.email || fieldErrors.password || emailIssue || passwordIssue)

  async function handleCheck() {
    setChecking(true)
    setCheckError(null)
    try {
      setChecked({ project: projectJson, report: await generateApi.validate(projectId) })
    } catch (err) {
      setChecked(undefined)
      setCheckError(userMessage((await readApiError(err)).message))
    } finally {
      setChecking(false)
    }
  }

  async function handleGenerate(e: FormEvent) {
    e.preventDefault()
    if (disabled) return
    setDownloaded(null)
    setGenerating(true)
    setFailure(null)
    try {
      const { blob, filename } = await generateApi.generate(projectId, { adminEmail: email.trim(), adminPassword: password })
      saveBlob(blob, filename)
      setDownloaded(filename)
      setPassword('')
      setTouched({ email: false, password: false })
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
        <p>Email và mật khẩu này tạo tài khoản quản trị đầu tiên khi bạn chạy ứng dụng trong file zip.</p>
        <IssueList title="Chưa thể tạo mã" issues={localIssues} />
        <form onSubmit={handleGenerate} noValidate className="generate-form">
          <Input
            label="Email admin"
            name="adminEmail"
            type="email"
            autoComplete="off"
            value={email}
            error={(touched.email ? fieldErrors.email : undefined) ?? emailIssue}
            onBlur={() => setTouched((current) => ({ ...current, email: true }))}
            onChange={(e) => {
              setEmail(e.target.value)
              setTouched((current) => ({ ...current, email: true }))
              setFailure((current) => clearFieldApiError(current, 'adminEmail'))
            }}
          />
          <Input
            label="Mật khẩu admin"
            name="adminPassword"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={password}
            error={(touched.password ? fieldErrors.password : undefined) ?? passwordIssue}
            onBlur={() => setTouched((current) => ({ ...current, password: true }))}
            onChange={(e) => {
              setPassword(e.target.value)
              setTouched((current) => ({ ...current, password: true }))
              setFailure((current) => clearFieldApiError(current, 'adminPassword'))
            }}
          />
          <label className="generate-check">
            <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
            Hiện mật khẩu
          </label>
          <Button type="submit" icon={Rocket} disabled={disabled}
            title={fieldErrors.email || fieldErrors.password ? 'Nhập email và mật khẩu hợp lệ' : undefined}>
            {generating ? 'Đang sinh code...' : 'Generate và tải zip'}
          </Button>
        </form>

        {failure && (failedIssues.length > 0 || (!emailIssue && !passwordIssue && !failure.details?.length)) && (
          <Alert>
            {userMessage(failure.message, 'Chưa thể tạo mã')}
            <IssueList title="Chưa thể tạo mã" issues={failedIssues} />
          </Alert>
        )}
        {downloaded && <Alert tone="info">Đã tải {downloaded}. Giải nén rồi chạy start.sh hoặc start.bat.</Alert>}
      </section>
    </div>
  )
}
