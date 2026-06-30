# PMEAT Upload API

## Endpoints

- `POST /api/v1/files/upload`: authenticated multipart upload endpoint for single or multiple files
- `PATCH /api/v1/users/:id`: accepts `avatarFileId` so profile avatar can be updated from an existing uploaded file

## Multipart contract

### `POST /api/v1/files/upload`

Form fields:

- `category`: `avatar` | `image` | `document` | `attachment`
- `files`: one or more file parts

Validation:

- category-specific MIME type allowlist
- category-specific extension allowlist
- category-specific per-file size limit
- category-specific file count limit
- request-level global multipart limits

### Avatar profile update

JSON body:

- `avatarFileId`: UUID returned by `POST /api/v1/files/upload` when the file was uploaded with `category=avatar`

Result:

- resolves the stored file metadata
- stores the file public URL on `users.avatar`
- returns the updated user payload

## Storage providers

- `cloudinary`
- `s3`
- `r2` (Cloudflare R2 via S3-compatible API)

The active provider is selected with `STORAGE_PROVIDER`.
