# model/inference.py
import torch
import timm
from torchvision import transforms
import torch.nn.functional as F
import os

if torch.cuda.is_available():
    device = torch.device('cuda')
elif getattr(torch.backends, 'mps', None) is not None and torch.backends.mps.is_available():
    # Apple Silicon GPU — much faster than CPU for the TTA forward passes below
    device = torch.device('mps')
else:
    device = torch.device('cpu')
decade_labels = ['1930s', '1940s', '1950s', '1960s', '1970s']

CHECKPOINT_PATH = os.path.join(os.path.dirname(__file__), 'checkpoints', 'best_model_v3.pt')

model = timm.create_model('efficientnet_b3', pretrained=False, num_classes=5, drop_rate=0.3)
model.load_state_dict(torch.load(CHECKPOINT_PATH, map_location=device))
model = model.to(device)
model.eval()

tta_transforms = [
    transforms.Compose([
        transforms.Resize((300, 300)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ]),
    transforms.Compose([
        transforms.Resize((300, 300)),
        transforms.RandomHorizontalFlip(p=1.0),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ]),
    transforms.Compose([
        transforms.Resize((330, 330)),
        transforms.CenterCrop((300, 300)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ]),
]

def predict_decade(pil_image):
    """
    Takes a PIL image, returns a dict of decade -> probability,
    using Test-Time Augmentation (3 views averaged).
    """
    image = pil_image.convert('RGB')
    probs_sum = torch.zeros(1, 5).to(device)

    for t in tta_transforms:
        img_tensor = t(image).unsqueeze(0).to(device)
        with torch.no_grad():
            outputs = model(img_tensor)
            probs = F.softmax(outputs, dim=1)
        probs_sum += probs

    avg_probs = (probs_sum / len(tta_transforms))[0].cpu().numpy()
    result = {decade_labels[i]: float(avg_probs[i]) for i in range(5)}
    return result