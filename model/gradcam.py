# model/gradcam.py
from pytorch_grad_cam import GradCAM
from pytorch_grad_cam.utils.model_targets import ClassifierOutputTarget
from pytorch_grad_cam.utils.image import show_cam_on_image
import numpy as np
from torchvision import transforms
from model.inference import model, device

target_layers = [model.conv_head]

def get_gradcam_overlay(pil_image, predicted_class_index):
    """
    Takes a PIL image and the predicted class index,
    returns a numpy array image with the GradCAM heatmap overlaid.
    """
    transform = transforms.Compose([
        transforms.Resize((300, 300)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])
    input_tensor = transform(pil_image.convert('RGB')).unsqueeze(0).to(device)

    cam = GradCAM(model=model, target_layers=target_layers)
    targets = [ClassifierOutputTarget(predicted_class_index)]
    grayscale_cam = cam(input_tensor=input_tensor, targets=targets)[0]

    rgb_img = np.array(pil_image.convert('RGB').resize((300, 300))) / 255.0
    visualization = show_cam_on_image(rgb_img, grayscale_cam, use_rgb=True)
    return visualization