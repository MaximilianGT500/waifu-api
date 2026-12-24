variable "PREFIX" {
  default = "ghcr.io/maximiliangt500/waifu-api"
}

variable "TAGS" {
  default = "dev"
}

variable "VERSION" {
  default = "dev"
}

variable "REVISION" {
  default = ""
}

variable "CREATED" {
  default = ""
}

variable "SOURCE" {
  default = "https://github.com/MaximilianGT500/waifu-api"
}

variable "PLATFORMS" {
  default = ""
}

variable "CACHE" {
  default = ""
}

function "meta" {
  params = [description]
  result = {
    "org.opencontainers.image.title"       = "Waifu API"
    "org.opencontainers.image.description" = description
    "org.opencontainers.image.version"     = VERSION
    "org.opencontainers.image.revision"    = REVISION
    "org.opencontainers.image.created"     = CREATED
    "org.opencontainers.image.source"      = SOURCE
    "org.opencontainers.image.licenses"    = "MIT"
  }
}

group "default" {
  targets = ["image"]
}

target "image" {
  name = item.name
  matrix = {
    item = [
      {
        name        = "backend"
        context     = "."
        dockerfile  = "backend/Dockerfile"
        description = "REST API of Waifu API"
      },
      {
        name        = "gateway"
        context     = "deploy/gateway"
        dockerfile  = "Dockerfile"
        description = "Load balancer in front of the Waifu API instances"
      },
      {
        name        = "frontend"
        context     = "frontend"
        dockerfile  = "Dockerfile"
        description = "Website of Waifu API"
      },
      {
        name        = "docs"
        context     = "."
        dockerfile  = "docs/Dockerfile"
        description = "Documentation of Waifu API"
      },
    ]
  }
  context    = item.context
  dockerfile = item.dockerfile
  args = {
    VERSION  = VERSION
    REVISION = REVISION
    CREATED  = CREATED
  }
  tags      = [for tag in split(",", TAGS) : "${PREFIX}-${item.name}:${tag}"]
  labels    = meta(item.description)
  platforms = PLATFORMS == "" ? [] : split(",", PLATFORMS)
  annotations = PLATFORMS == "" ? [] : [
    for key, value in meta(item.description) : "index,manifest:${key}=${value}"
  ]
  cache-from = CACHE == "gha" ? ["type=gha,scope=${item.name}"] : []
  cache-to   = CACHE == "gha" ? ["type=gha,scope=${item.name},mode=max"] : []
}
