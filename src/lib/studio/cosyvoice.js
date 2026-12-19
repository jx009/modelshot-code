// Public constants only. A voice created for one target_model cannot be
// synthesized by another model, even in the same DashScope workspace.
export const COSY_MODELS = ["cosyvoice-v3.5-plus", "cosyvoice-v3.5-flash"];
export const cosyProvider = model => "aliyun-" + model.replaceAll(".", "-");
export const cosyModel = provider => COSY_MODELS.find(model => cosyProvider(model) === provider);
export const COSY_CONSENT = "self-aliyun-v1";
