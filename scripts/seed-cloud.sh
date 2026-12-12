#!/usr/bin/env bash
# Tạo bảng và nạp dữ liệu mock (tài khoản admin/staff/user, workspace, project mẫu) vào DB trên cloud.
# Chuỗi kết nối nằm trong local/cloud.env (thư mục local/ đã bị gitignore), KHÔNG đưa vào git.
#
# Dùng:  ./scripts/seed-cloud.sh            migrate + seed (upsert, không xóa gì), hỏi xác nhận
#        ./scripts/seed-cloud.sh -y         như trên, bỏ qua xác nhận
#        ./scripts/seed-cloud.sh --reset    XÓA SẠCH dữ liệu mọi bảng rồi seed lại từ đầu
#                                           (giữ cấu trúc bảng; phải gõ tên database để xác nhận, không dùng được với -y)
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
env_file="${CLOUD_ENV_FILE:-$root/local/cloud.env}"

reset=0
yes=0
for arg in "$@"; do
  case "$arg" in
    --reset) reset=1 ;;
    -y) yes=1 ;;
    *) echo "Tham số không hợp lệ: $arg" >&2; exit 2 ;;
  esac
done

if [[ $reset -eq 1 && $yes -eq 1 ]]; then
  echo "--reset xóa toàn bộ dữ liệu nên không dùng chung với -y." >&2
  exit 2
fi

if [[ ! -f "$env_file" ]]; then
  echo "Thiếu $env_file. Tạo file với 1 dòng: DATABASE_URL=<External Database URL của Render>" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$env_file"
set +a

: "${DATABASE_URL:?DATABASE_URL trống trong $env_file}"

# Render Postgres bắt buộc SSL khi kết nối từ ngoài; DB local thì không cần
if [[ "$DATABASE_URL" != *sslmode=* && "$DATABASE_URL" != *localhost* && "$DATABASE_URL" != *127.0.0.1* ]]; then
  sep='?'; [[ "$DATABASE_URL" == *\?* ]] && sep='&'
  DATABASE_URL="${DATABASE_URL}${sep}sslmode=require"
fi
export DATABASE_URL

host="$(printf '%s' "$DATABASE_URL" | sed -E 's#^[a-z]+://[^@]*@([^/?]+).*#\1#')"
dbname="$(printf '%s' "$DATABASE_URL" | sed -E 's#^[a-z]+://[^/]*/([^?]+).*#\1#')"

if [[ $reset -eq 1 ]]; then
  echo "CẢNH BÁO: sẽ XÓA TOÀN BỘ dữ liệu (user, project, workspace, token, audit...) trong"
  echo "  database: $dbname"
  echo "  máy chủ : $host"
  read -r -p "Gõ đúng tên database để xác nhận: " typed
  [[ "$typed" == "$dbname" ]] || { echo "Không khớp, đã hủy."; exit 1; }
else
  echo "Sẽ migrate và seed vào: $host / $dbname"
  if [[ $yes -ne 1 ]]; then
    read -r -p "Tiếp tục? [y/N] " answer
    [[ "$answer" == "y" || "$answer" == "Y" ]] || { echo "Đã hủy."; exit 0; }
  fi
fi

cd "$root/src/backend"
pnpm exec prisma migrate deploy

if [[ $reset -eq 1 ]]; then
  echo "Đang xóa dữ liệu..."
  # Mọi bảng trong schema public trừ lịch sử migration của Prisma
  pnpm exec prisma db execute --stdin <<'SQL'
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables
           WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  LOOP
    EXECUTE 'TRUNCATE TABLE ' || quote_ident(r.tablename) || ' RESTART IDENTITY CASCADE';
  END LOOP;
END $$;
SQL
fi

# Seed từ chối chạy khi NODE_ENV=production; chạy từ máy local nên không đặt biến này
env -u NODE_ENV pnpm db:seed
