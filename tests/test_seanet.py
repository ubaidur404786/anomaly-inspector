import torch

from src.seanet import SEANet, TopKPooling


def test_window_score_is_the_average_of_the_top_moments():
    model = SEANet(n_classes=2).eval()
    window, moments = model(torch.randn(3, 1, 1800))  # 5 seconds of ECG at 360 Hz
    assert window.shape == (3, 2) and moments.shape == (3, 2, 1800)
    top = moments.topk(180, dim=2).values.mean(dim=2)
    assert torch.allclose(window, top, atol=1e-6)


def test_hand_calculation():
    scores = torch.tensor([0.1, 0.2, 2.0, 3.0, 0.1])
    pool = TopKPooling(d=2, n_classes=1, d_attn=2, dropout=0.0, top_frac=0.4, max_len=5).eval()
    pool.positions.zero_()
    # Make the pooling simple: attention is always 1 and the classifier copies feature 0.
    pool.attention_head = torch.nn.Sequential(torch.nn.Linear(2, 1), torch.nn.Threshold(9, 1.0))
    torch.nn.init.zeros_(pool.attention_head[0].weight)
    torch.nn.init.zeros_(pool.attention_head[0].bias)
    pool.instance_classifier.weight.data = torch.tensor([[1.0, 0.0]])
    pool.instance_classifier.bias.data.zero_()
    window, _ = pool(torch.stack([scores, torch.zeros(5)]).unsqueeze(0))
    assert torch.isclose(window[0, 0], torch.tensor(2.5))
