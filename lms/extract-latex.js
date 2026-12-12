// MathJax가 script[type^="math/tex"]에 보관한 TeX 원문을 출력합니다.
// LLM prompt: 이 배열은 퀴즈 문제와 보기 5개, 총 n문제로 (1+5)*n개의 LaTeX raw임. 문제 k번에 필요한 사진은 k.png로 제공됨. array.len == 6*n인지 확인하고, 모든 문제를 풀것

(() => {
  const elements = document.querySelectorAll('script[type^="math/tex"]');
  const mathTexts = Array.from(elements, element => element.textContent.trim());
  console.log(mathTexts);
})();
