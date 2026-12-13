# 独立语音节点（不要在 Web 主机运行）

由独立推理环境维护 Python 3.11+、requirements.txt 与带 libmp3lame 的 FFmpeg。依据 sherpa-onnx 的 Kokoro 多语言模型说明与 Python API 示例，适配 `kokoro-multi-lang-v1_0` 目录。部署前核对具体权重、声音、字典及 espeak-ng 许可；仓库不含权重，不会在启动时下载。固定验收后的发行版本和模型校验值，勿自动切换权重。

- `KOKORO_DIR`：只读目录，含 model.onnx、voices.bin、tokens.txt、espeak-ng-data、lexicon-us-en.txt、lexicon-zh.txt、date-zh.fst、number-zh.fst。
- `KOKORO_SPEAKERS`：显式映射前台可选 ID 到模型的 speaker index，例 `{"zh_demo":52,"en_demo":1}`。先用实际版本核对语种、声音与许可，这不是自动发布清单。
- `SPEECH_SERVICE_KEY`：独立服务凭据，至少 32 字节，交由部署环境注入。在管理台配置同一凭据，不上传到浏览器用户端。
- 隔离环境从本目录以 `uvicorn app:app --host 127.0.0.1 --port 8310 --workers 1 --lifespan off --no-access-log` 运行，前置内网 TLS 代理，限流、禁止缓存和请求体日志。并发满时返回 429，不排无限队列。使用独立进程管理和请求超时监控。
- 管理台选择独立 Kokoro，模型名 `kokoro`，填写代理地址和上面的音色 ID。每个音色单独合成、检测、试听、确认，全部通过再启用。对多音字、历史年代、数字、中英混读和完整尾音留样；不达质量线时不要设为默认。

## 独立镜像和就绪检查

CI 采用仓库根目录的 `Dockerfile.speech`、目标 `speech`，将已核验权重只读挂载至 `/models/kokoro`。容器内端口 8310；禁止公网暴露，代理转发 `POST /v1/audio/speech` 和 `GET /ready`。两者均需同一服务令牌。健康请求不运行推理，返回 `engine:kokoro`、`format:mp3`、`marks:sentence`、忙碌标志及已配置音色 ID。正式上架还必须在后台完成真实合成和逐个试听确认。服务端合成响应的 `X-Speech-Marks` 为 `[累计 Unicode 码点数, 累计毫秒]` 数组，最多 24 项，代理应原样保留。部署节点同时更新媒体检测服务的能力声明。
